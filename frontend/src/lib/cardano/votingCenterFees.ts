import { isAxiosError } from 'axios';
import type { CardanoApiWallet } from '@/models/wallet';
import { signingOutcome } from '@/lib/transactionOutcome';
import axiosInstance from '@/services/axiosInstance';

export const DEFAULT_DONATION_ADA = '2';
/** One-tap donation amounts offered before the free-form field, all at or above the minimum. */
export const DONATION_PRESETS_ADA = ['2', '5', '10'] as const;
/** The fee service accepts at most this many wallet inputs per build. */
export const MAX_WALLET_UTXOS = 100;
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
  'sponsorship_limit_reached' | 'sponsorship_unavailable';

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
      utxos: (utxos ?? []).slice(0, MAX_WALLET_UTXOS),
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
