'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { inputBase } from '@/components/ui/classes';
import { RoleSigning } from '@/components/votingCenter/RoleSigning';
import { sendSignedBatch } from '@/components/votingCenter/sendSignedBatch';
import type {
  SigningActions,
  SigningBatch,
  SigningLoad,
  SigningTransaction,
} from '@/components/votingCenter/roleSigning.types';
import { errorCode } from '@/lib/cardano/votingCenterFees';
import type { ProfileSigningAnchor } from '@/lib/profileHosting.types';
import type { CardanoApiWallet } from '@/models/wallet';
import axios from '@/services/axiosInstance';

const base = '/voting-center/role-votes';
type Batch = { batchId: string; transactions: SigningTransaction[] };
type Fee = { mode: 'sponsored' } | { mode: 'self-pay'; offlineAddress: string };
const sponsorRefusals = [
  'sponsorship_limit_reached',
  'sponsorship_unavailable',
];

/**
 * A DRep signed in with Cardano Signer publishes its profile through the same
 * signer as its votes: 1694.io builds and keeps the update, the DRep key signs
 * it away from the browser, and the server sends it once the signature checks.
 */
export function ProfileRoleSigning({
  drepId,
  credential,
  anchor,
  wallet,
  beforeSend,
  onSent,
  onCancel,
}: {
  drepId: string;
  credential: string;
  anchor: ProfileSigningAnchor;
  wallet?: CardanoApiWallet;
  /** Re-checks ownership and the published base; throws to stop the send. */
  beforeSend: () => Promise<void>;
  onSent: (txHash: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('profileHosting.roleSigning');
  const [fee, setFee] = useState<Fee>({ mode: 'sponsored' });
  const [address, setAddress] = useState('');
  const [needsPayer, setNeedsPayer] = useState(false);
  const [batch, setBatch] = useState<SigningBatch>();
  const [failed, setFailed] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const sent = useRef(false);

  useEffect(() => {
    if (needsPayer) return;
    const controller = new AbortController();
    axios
      .post<Batch>(
        `${base}/drep-update`,
        { credential, fee, anchor: { url: anchor.url, hash: anchor.hash } },
        { signal: controller.signal },
      )
      .then(({ data }) => {
        if (data.transactions.length !== 1)
          throw new Error('transaction_mismatch');
        setBatch({ id: data.batchId, transactions: data.transactions });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const code = String(errorCode(error) ?? 'build_failed');
        if (fee.mode === 'sponsored' && sponsorRefusals.includes(code))
          setNeedsPayer(true);
        else setFailed(code);
      });
    return () => controller.abort();
  }, [credential, fee, anchor.url, anchor.hash, needsPayer, attempt]);

  async function refresh(id: string) {
    const { data } = await axios.get<Batch>(`${base}/batches/${id}`);
    if (data.transactions.length !== 1) throw new Error('transaction_mismatch');
    setBatch({ id, transactions: data.transactions });
    return data.transactions[0];
  }

  const actions: SigningActions = {
    preferOfflinePayment: fee.mode === 'self-pay',
    signPayment: wallet
      ? (tx) => wallet.signTx(tx.file.envelope.cborHex, true)
      : undefined,
    async verify(id, txHash, proof) {
      try {
        await axios.post(`${base}/${txHash}/signature`, {
          ...proof,
          credential,
        });
      } catch (error) {
        throw new Error(String(errorCode(error) ?? 'signature_refused'));
      }
      await refresh(id);
    },
    async send(id) {
      await beforeSend();
      let refused: unknown;
      try {
        await sendSignedBatch(`${base}/batches/${id}`);
      } catch (error) {
        refused = error;
      }
      // The send's own refusal is the reason shown, even if the re-read fails too.
      const tx = await refresh(id).catch((error: unknown) => {
        throw refused ?? error;
      });
      if (
        !sent.current &&
        (tx.state === 'pending' ||
          tx.state === 'submitted' ||
          tx.state === 'confirmed')
      ) {
        sent.current = true;
        onSent(tx.txHash);
        return;
      }
      if (refused) throw refused;
      if (!sent.current) throw new Error('send_unconfirmed');
    },
  };

  let load: SigningLoad = { state: 'loading' };
  if (failed)
    load = {
      state: 'failed',
      retry: () => {
        setFailed(undefined);
        setAttempt((n) => n + 1);
      },
    };
  else if (batch) load = { state: 'loaded', batch };

  return (
    <section className="gap-space-4 flex min-w-0 flex-col">
      <div className="base_container gap-space-2 pt-space-5 flex min-w-0 flex-col">
        <p>{t('intro')}</p>
        <p className="wrap-anywhere">
          <span className="text-text-secondary">{t('drep')} </span>
          {drepId}
        </p>
        <p className="wrap-anywhere">
          <span className="text-text-secondary">{t('anchor')} </span>
          {anchor.url}
        </p>
      </div>
      {needsPayer ? (
        <div className="base_container gap-space-3 flex min-w-0 flex-col items-start">
          <Alert kind="warning" title={t('payerTitle')}>
            {t('payerBody')}
          </Alert>
          <Field className="w-full">
            <FieldLabel>{t('payerAddress')}</FieldLabel>
            <input
              className={inputBase}
              value={address}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => setAddress(event.target.value)}
            />
          </Field>
          <Button
            disabled={!address.trim()}
            onClick={() => {
              setBatch(undefined);
              setFailed(undefined);
              setFee({
                mode: 'self-pay',
                offlineAddress: address.trim().toLowerCase(),
              });
              setNeedsPayer(false);
            }}
          >
            {t('payerContinue')}
          </Button>
        </div>
      ) : (
        <RoleSigning title={t('title')} load={load} actions={actions} />
      )}
      {failed && (
        <p role="alert" className="base_container text-status-danger">
          {t('buildFailed')}
        </p>
      )}
      <div className="base_container pb-space-5">
        <Button variant="secondary" onClick={onCancel}>
          {t('back')}
        </Button>
      </div>
    </section>
  );
}
