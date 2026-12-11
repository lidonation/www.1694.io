import axiosInstance from '../axiosInstance';
import type {
  SignedProof,
  SigningChallenge,
} from '@/components/signing/signing.types';

export type DonorNameSource = { drepProfileId: number } | { entityId: string };

export interface DonorNameChoice {
  source: DonorNameSource;
  name: string;
  /** DRep ID or entity ID, as the signed message names it. */
  id: string;
  /** The public profile path the Treasury donor line links. */
  href: string;
}

export interface MyDonation {
  reference: string;
  transaction: string;
  /** Exact decimal lovelace. */
  amount: string;
  date: string;
  epoch: number;
  otherWallets: number;
  state: 'named' | 'last_confirmed' | 'no_name';
  name: DonorNameChoice | null;
  provedAt: string | null;
  method: SignedProof['method'] | null;
}

export interface DonorChallenge extends SigningChallenge {
  /** This wallet's current names on the requested donations, replaced by a new proof. */
  replacements: MyDonation[];
}

export function reproofMatches(
  challenge: DonorChallenge,
  reference: string,
  name: DonorNameChoice,
) {
  return challenge.replacements.some(
    ({ reference: current, name: existing }) =>
      current === reference &&
      existing &&
      ('drepProfileId' in name.source
        ? 'drepProfileId' in existing.source &&
          existing.source.drepProfileId === name.source.drepProfileId
        : 'entityId' in existing.source &&
          existing.source.entityId === name.source.entityId),
  );
}

export interface DonorNamed {
  donations: string[];
  provedAt: string;
}

export const donorRefusalCodes = [
  'wallet_did_not_pay',
  'name_not_allowed',
  'script_address',
  'invalid_address',
  'wrong_network',
  'wrong_session',
  'another_address_signed',
  'challenge_expired',
  'challenge_used',
  'rate_limited',
  'service_unavailable',
] as const;
export type DonorRefusalCode = (typeof donorRefusalCodes)[number] | 'unknown';

const errorResponse = (error: unknown) =>
  (error as { response?: { status?: unknown; data?: { code?: unknown } } })
    ?.response;

export function donorRefusalCode(error: unknown): DonorRefusalCode {
  const code = errorResponse(error)?.data?.code;
  return (donorRefusalCodes as readonly unknown[]).includes(code)
    ? (code as DonorRefusalCode)
    : 'unknown';
}

/** The cookie guard's own 401 carries no refusal code: the session ended. */
export function donorSessionEnded(error: unknown): boolean {
  const response = errorResponse(error);
  return response?.status === 401 && typeof response.data?.code !== 'string';
}

export const donorNamesQueryKey = ['donor-names'] as const;

export async function getDonorNameChoices(signal?: AbortSignal) {
  const response = await axiosInstance.get<DonorNameChoice[]>(
    'donor-names/names',
    { signal },
  );
  return response.data;
}

export async function getMyDonations(signal?: AbortSignal) {
  const response = await axiosInstance.get<MyDonation[]>('donor-names/mine', {
    signal,
  });
  return response.data;
}

export async function requestDonorChallenge(
  input: { source: DonorNameSource; donations: string[] },
  signal?: AbortSignal,
) {
  const response = await axiosInstance.post<DonorChallenge>(
    'donor-names/challenge',
    input,
    { signal },
  );
  return response.data;
}

export async function proveDonorName(proof: SignedProof, signal?: AbortSignal) {
  const response = await axiosInstance.post<DonorNamed>('donor-names', proof, {
    signal,
  });
  return response.data;
}

export async function removeDonorName(reference: string, signal?: AbortSignal) {
  await axiosInstance.delete(`donor-names/${encodeURIComponent(reference)}`, {
    signal,
  });
}
