import { blake2bHex } from 'blakejs';
import { Serialization, TxCBOR } from '@meshsdk/core-cst';
import type { CardanoApiWallet } from '@/models/wallet';
import { dRepPhraseProcessor } from '@/lib/utils';
import axios from '@/services/axiosInstance';
import { signingOutcome, submitWithOutcome } from '@/lib/transactionOutcome';
import {
  registrationIdentity,
  registrationInputs,
  registrationParameters,
} from './drepRegistration';
import { addressHexToBech32 } from './address';
import {
  applyGovernanceTxParts,
  drepDeregistrationCertificate,
} from './governance';
import {
  assembleSignedTransaction,
  createMeshTxBuilder,
  estimateTtlSlot,
  transactionId,
} from './transaction';

export async function retireDRep({
  api,
  drepId,
  isCurrent,
  onPhase,
}: {
  api?: CardanoApiWallet;
  drepId: string;
  isCurrent: () => boolean;
  onPhase: (phase: 'waiting' | 'sending') => void;
}) {
  const keyHash = dRepPhraseProcessor(drepId);
  if (!api || !/^[a-f\d]{56}$/.test(keyHash))
    return { state: 'wrongKey' } as const;
  const identity = await registrationIdentity(api).catch(() => undefined);
  if (!identity || identity.keyHash !== keyHash || !isCurrent())
    return { state: 'wrongKey' } as const;
  const [record, { protocol }, { inputs }] = await Promise.all([
    axios
      .get<{ retired: boolean; deposit?: string }>(
        `/dreps/${identity.id}/retirement`,
      )
      .then(({ data }) => data),
    registrationParameters(),
    registrationInputs(api),
  ]);
  if (record?.retired === true) return { state: 'retired' } as const;
  const deposit = record?.deposit;
  if (
    record?.retired !== false ||
    typeof deposit !== 'string' ||
    !/^\d+$/.test(deposit) ||
    !inputs.length
  )
    return { state: 'prepareFailed' } as const;
  // Certify the key the wallet just proved, not the globally connected DRep.
  const certificate = drepDeregistrationCertificate(keyHash, deposit);
  const [first, ...rest] = inputs;
  const changeAddress = addressHexToBech32(identity.change);
  const builder = createMeshTxBuilder(protocol, changeAddress);
  applyGovernanceTxParts(builder, [certificate]);
  // The refund may cover the fee, but the ledger still requires a spending input.
  const unsigned = await builder
    .txIn(
      first.input.txHash,
      first.input.outputIndex,
      first.output.amount,
      first.output.address,
      first.output.scriptRef ? first.output.scriptRef.length / 2 : 0,
    )
    .selectUtxosFrom(rest)
    .changeAddress(changeAddress)
    .invalidHereafter(estimateTtlSlot())
    .complete();
  const sameWallet = async () => {
    const now = await registrationIdentity(api).catch(() => undefined);
    return (
      isCurrent() && now?.keyHash === keyHash && now.change === identity.change
    );
  };
  if (!(await sameWallet())) return { state: 'wrongKey' } as const;
  onPhase('waiting');
  let signed: string;
  try {
    signed = assembleSignedTransaction(
      unsigned,
      await api.signTx(unsigned, false),
    );
    const witnesses = Serialization.Transaction.fromCbor(TxCBOR(signed))
      .witnessSet()
      .vkeys();
    if (
      !witnesses
        ?.values()
        .some(
          (witness) =>
            blake2bHex(Buffer.from(witness.vkey(), 'hex'), undefined, 28) ===
            keyHash,
        )
    )
      return { state: 'signFailed' } as const;
  } catch (error) {
    return {
      state:
        signingOutcome(error).status === 'declined' ? 'declined' : 'signFailed',
    } as const;
  }
  if (!(await sameWallet())) return { state: 'wrongKey' } as const;
  const hash = transactionId(unsigned);
  onPhase('sending');
  const result = await submitWithOutcome(hash, () => api.submitTx(signed));
  if (result.status === 'submitted')
    return { state: 'submitted', hash } as const;
  return {
    state: result.status === 'rejected' ? 'rejected' : 'signFailed',
  } as const;
}
