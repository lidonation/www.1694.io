import { isAxiosError } from 'axios';
import { decode } from 'cbor2';
import type { CardanoApiWallet } from '@/models/wallet';
import { signingOutcome } from '@/lib/transactionOutcome';
import axiosInstance from '@/services/axiosInstance';

export const DEFAULT_DONATION_ADA = '2';
/** One-tap donation amounts offered before the free-form field, all at or above the minimum. */
export const DONATION_PRESETS_ADA = ['2', '5', '10'] as const;
/** The fee service accepts at most this many wallet inputs per build. */
const MAX_WALLET_UTXOS = 100;
/** One longer input makes the fee service refuse the whole request. */
const MAX_UTXO_HEX_LENGTH = 4096;
export type FeeMode = 'sponsored' | 'self-pay';
export type FeeSelection = { mode: FeeMode; donationAda?: string };
export type FeeChoice = {
  mode: FeeMode;
  donationLovelace?: string;
  wallet?: { changeAddress: string; utxos: string[] };
};
export type FeeDraft = {
  mode: FeeMode;
  txHash: string;
  unsignedTx: string;
  feeLovelace: string;
};
export type FeeState = {
  block?: { hash: string; height?: number };
  txHash: string;
  state:
    'draft' | 'pending' | 'submitted' | 'confirmed' | 'rejected' | 'expired';
};
export type FeeFallback =
  | 'sponsorship_limit_reached'
  | 'sponsorship_unavailable'
  | 'sponsorship_needs_drep';

const NEEDS_DREP = [
  'not_delegated',
  'always_abstain',
  'always_no_confidence',
  'drep_not_registered',
  'drep_retired',
];

/** Why a survey answer has to be self-paid, when paying it yourself helps. */
export function surveyFeeFallback(
  { mode, donationAda }: FeeSelection,
  code: unknown,
): FeeFallback | undefined {
  if (mode === 'sponsored' && NEEDS_DREP.some((reason) => reason === code))
    return 'sponsorship_needs_drep';
  if (donationAda !== undefined && code === 'sponsorship_unavailable')
    return code;
}

// Fee drafts expire 300 slots after they are built; keep a minute to sign and send.
export const DRAFT_REVIEW_MS = 240_000;

export function donationLovelace(ada: string): string {
  const match = /^(\d{1,10})(?:\.(\d{1,6}))?$/.exec(ada);
  if (!match) throw new Error('donation_below_minimum');
  if (Number(match[1]) < 2) throw new Error('donation_below_minimum');
  return `${Number(match[1])}${(match[2] ?? '').padEnd(6, '0')}`;
}

/** Whether `donationLovelace` accepts this ada amount. */
export function isValidDonation(ada: string): boolean {
  try {
    donationLovelace(ada);
    return true;
  } catch {
    return false;
  }
}

export function errorCode(error: unknown): unknown {
  if (!error || typeof error !== 'object') return;
  return (error as { response?: { data?: { code?: unknown } } }).response?.data
    ?.code;
}

function fallback(error: unknown): FeeFallback | undefined {
  const code = errorCode(error);
  if (
    code === 'sponsorship_limit_reached' ||
    code === 'sponsorship_unavailable'
  )
    return code;
}

/**
 * The ADA in a wallet input the fee service can spend, or null when it holds
 * tokens, a datum or a script. An input that cannot be read is left for the
 * service to judge.
 */
function adaOnly(utxo: string): bigint | null {
  let output: unknown;
  try {
    output = decode<unknown[]>(utxo, { encoding: 'hex' })[1];
  } catch {
    return BigInt(0);
  }
  const fields =
    output instanceof Map
      ? [output.get(1), output.get(2) ?? output.get(3)]
      : Array.isArray(output)
        ? output.slice(1)
        : undefined;
  if (!fields) return BigInt(0);
  const [value, extra] = fields as unknown[];
  if (extra !== undefined) return null;
  return typeof value === 'number' || typeof value === 'bigint'
    ? BigInt(value)
    : null;
}

/** The inputs worth sending to the fee service, largest first, within its limits. */
export function spendableUtxos(utxos: readonly string[] | undefined): string[] {
  return (utxos ?? [])
    .flatMap((utxo) => {
      const ada = utxo.length > MAX_UTXO_HEX_LENGTH ? null : adaOnly(utxo);
      return ada === null ? [] : [{ utxo, ada }];
    })
    .sort((a, b) => (a.ada === b.ada ? 0 : a.ada > b.ada ? -1 : 1))
    .slice(0, MAX_WALLET_UTXOS)
    .map(({ utxo }) => utxo);
}

export async function walletFeeChoice(
  wallet: Pick<CardanoApiWallet, 'getChangeAddress' | 'getUtxos'> | undefined,
  selection: FeeSelection,
): Promise<FeeChoice> {
  const choice: FeeChoice = { mode: selection.mode };
  if (selection.donationAda !== undefined)
    choice.donationLovelace = donationLovelace(selection.donationAda);
  if (choice.mode === 'self-pay' || choice.donationLovelace !== undefined) {
    if (!wallet) throw new Error('wallet_funding_required');
    const [utxos, changeAddress] = await Promise.all([
      wallet.getUtxos(),
      wallet.getChangeAddress(),
    ]);
    choice.wallet = {
      changeAddress,
      utxos: spendableUtxos(utxos),
    };
  }
  return choice;
}

export async function prepareVotingFees(
  wallet: Pick<CardanoApiWallet, 'getChangeAddress' | 'getUtxos'>,
  selection: FeeSelection,
  prepare: (choice: FeeChoice) => Promise<FeeDraft>,
) {
  const choice = await walletFeeChoice(wallet, selection);
  try {
    return { status: 'review' as const, draft: await prepare(choice) };
  } catch (error) {
    const code = fallback(error);
    if (choice.mode === 'sponsored' && code)
      return { status: 'offer-self-pay' as const, code };
    throw error;
  }
}

export async function submitFees(payload: {
  txHash: string;
  walletCbor: string;
}) {
  const { data } = await axiosInstance.post<FeeState>(
    '/voting-center/fees/submit',
    payload,
  );
  return data;
}

export async function checkVotingFees(txHash: string) {
  const { data } = await axiosInstance.get<FeeState>(
    `/voting-center/fees/${encodeURIComponent(txHash)}`,
  );
  return data;
}

export async function signVotingFees(
  wallet: Pick<CardanoApiWallet, 'signTx'>,
  draft: FeeDraft,
  submit = submitFees,
) {
  let walletCbor: string;
  try {
    walletCbor = await wallet.signTx(draft.unsignedTx, true);
  } catch (error) {
    return signingOutcome(error);
  }
  return submitSignedVotingFees(draft, walletCbor, submit);
}

export async function submitSignedVotingFees(
  draft: FeeDraft,
  walletCbor: string,
  submit = submitFees,
) {
  try {
    const { state, txHash } = await submit({
      txHash: draft.txHash,
      walletCbor,
    });
    if (txHash !== draft.txHash || state === 'draft')
      return { status: 'pending' as const, hash: draft.txHash };
    return { status: state, hash: draft.txHash };
  } catch (error) {
    const code = fallback(error);
    if (draft.mode === 'sponsored' && code)
      return { status: 'offer-self-pay' as const, code };
    // The provider refused before sending; the same draft can be signed again.
    if (errorCode(error) === 'submission_unavailable')
      return { status: 'retry' as const, hash: draft.txHash };
    const status = isAxiosError(error) ? error.response?.status : undefined;
    if (status && [400, 401, 403, 404, 409, 422].includes(status))
      return { status: 'failed' as const };
    return { status: 'pending' as const, hash: draft.txHash };
  }
}
