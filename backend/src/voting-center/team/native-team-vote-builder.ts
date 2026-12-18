import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import {
  DREP,
  COMMITTEE_MEMBER,
  type SurveyAssignment,
} from '../../action-surveys/action-surveys.contract';
import {
  inputRef,
  pureAda,
  transactionConfig,
} from '../../voting-center-fees/fee-transaction';
import { transactionMetadata } from '../../common/transaction-attribution';
import { feeError } from '../../voting-center-fees/fees.contract';
import type { VoteDraftRequest } from '../drep-vote.contract';
import { voteKinds } from '../role-votes/role-vote-intent';
import { satisfiesScript } from './native-vote-witnesses';
import { scriptVoteSurvey } from './script-vote-survey';

const twoDays = 48 * 60 * 60;
const bn = (number: number) => C.BigNum.from_str(String(number));

interface BuildNativeTeamVoteOptions {
  role?: 'drep' | 'committee';
  action: string;
  choice: keyof typeof voteKinds;
  rationale: VoteDraftRequest['rationale'];
  survey: SurveyAssignment | null;
  script: C.NativeScript;
  namedSigners: readonly string[];
  platformAddress: C.Address;
  inputs: C.TransactionUnspentOutput[];
  tipSlot: number;
  deadlineSlot: number;
  protocol: unknown;
}

/** A start fixed at the current tip makes satisfaction monotonic in the end slot. */
function deadline(
  script: C.NativeScript,
  keys: ReadonlySet<string>,
  tip: number,
  limit: number,
) {
  const valid = (slot: number) =>
    satisfiesScript(script, keys, { start: BigInt(tip), end: BigInt(slot) });
  if (limit <= tip || !valid(tip + 1))
    return feeError('native_script_unsatisfied', 422);
  let low = tip + 1;
  let high = limit;
  while (low < high) {
    const middle = low + Math.ceil((high - low) / 2);
    if (valid(middle)) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** Builds only a server-authored sponsored vote. The caller must lock, reserve and authorize it. */
export function buildNativeTeamVote(options: BuildNativeTeamVoteOptions) {
  const {
    action,
    choice,
    rationale,
    survey,
    script,
    namedSigners,
    platformAddress,
    tipSlot,
    deadlineSlot,
    protocol,
  } = options;
  if (
    !Number.isSafeInteger(tipSlot) ||
    tipSlot < 0 ||
    !Number.isSafeInteger(deadlineSlot) ||
    tipSlot > Number.MAX_SAFE_INTEGER - twoDays
  )
    return feeError('chain_unavailable', 503);
  const platformKey = platformAddress.payment_cred()?.to_keyhash();
  const allKeys = script.get_required_signers();
  const eligible = new Set(
    Array.from({ length: allKeys.len() }, (_, i) => allKeys.get(i).to_hex()),
  );
  if (!platformKey || eligible.has(platformKey.to_hex()))
    return feeError('invalid_governance_signer');
  const answer = scriptVoteSurvey(
    'native',
    script.hash(),
    choice,
    survey,
    rationale,
    options.role === 'committee' ? COMMITTEE_MEMBER : DREP,
  );
  const named = new Set(namedSigners);
  if (
    !eligible.size ||
    named.size !== namedSigners.length ||
    [...named].some((key) => !eligible.has(key)) ||
    (answer.proof === 'required-signers') !== named.size > 0
  )
    return feeError('invalid_named_signer', 422);
  const possible = named.size ? named : eligible;
  const ttl = deadline(
    script,
    possible,
    tipSlot,
    Math.min(deadlineSlot, tipSlot + twoDays),
  );
  const source = C.NativeScriptSource.new(script);
  const sizingKeys = C.Ed25519KeyHashes.new();
  for (const key of possible) sizingKeys.add(C.Ed25519KeyHash.from_hex(key));
  source.set_required_signers(sizingKeys);
  const match = /^([0-9a-f]{64})#([0-9]{1,5})$/.exec(action);
  if (!match || Number(match[2]) > 65535)
    return feeError('invalid_voting_intent');
  const vote = rationale
    ? C.VotingProcedure.new_with_anchor(
        voteKinds[choice],
        C.Anchor.new(
          C.URL.new(rationale.url),
          C.AnchorDataHash.from_hex(rationale.hash),
        ),
      )
    : C.VotingProcedure.new(voteKinds[choice]);
  const votes = C.VotingBuilder.new();
  votes.add_with_native_script(
    options.role === 'committee'
      ? C.Voter.new_constitutional_committee_hot_credential(
          C.Credential.from_scripthash(script.hash()),
        )
      : C.Voter.new_drep_credential(
          C.Credential.from_scripthash(script.hash()),
        ),
    C.GovernanceActionId.new(
      C.TransactionHash.from_hex(match[1]),
      Number(match[2]),
    ),
    vote,
    source,
  );
  const { config, maxTxSize } = transactionConfig(protocol);
  const builder = C.TransactionBuilder.new(config);
  builder.set_ttl_bignum(bn(ttl));
  builder.set_validity_start_interval_bignum(bn(tipSlot));
  builder.set_voting_builder(votes);
  for (const key of named)
    builder.add_required_signer(C.Ed25519KeyHash.from_hex(key));
  const metadata = transactionMetadata(
    platformAddress.network_id(),
    answer.metadata,
  );
  if (metadata) builder.set_metadata(metadata);

  const inputs = new Map(
    options.inputs
      .filter(
        (u) =>
          pureAda(u) &&
          u.output().address().to_hex() === platformAddress.to_hex(),
      )
      .map((u) => [inputRef(u.input()), u]),
  );
  const feeInputs: string[] = [];
  for (const [ref, input] of inputs) {
    builder.add_key_input(platformKey, input.input(), input.output().amount());
    feeInputs.push(ref);
    try {
      builder.add_change_if_needed(platformAddress);
    } catch {
      builder.set_min_fee(bn(0));
      continue;
    }
    if (builder.full_size() > maxTxSize)
      return feeError('voting_transaction_too_large', 422);
    let tx: C.FixedTransaction;
    try {
      tx = C.FixedTransaction.from_hex(builder.build_tx().to_hex());
    } catch {
      return feeError('voting_transaction_too_large', 422);
    }
    return {
      unsignedTx: tx.to_hex(),
      txHash: tx.transaction_hash().to_hex(),
      feeLovelace: tx.body().fee().to_str(),
      fundingKeyHash: platformKey.to_hex(),
      feeInputs,
      ttl,
    };
  }
  return feeError('sponsorship_unavailable', 409);
}
