import { CONFIGURED_NETWORK_ID } from '@/constants';
import {
  addressHexToBech32,
  drepKeyHashToBech32,
  networkIdFromRewardAddress,
} from '@/lib/cardano/address';
import { fromBech32ToHex, getPubDRepID } from '@/lib/getDrepId';
import type { CardanoApiWallet } from '@/models/wallet';
import axiosInstance from '@/services/axiosInstance';

export type WalletGovernanceRole = 'drep' | 'delegator';
export type OfflineRole = 'spo' | 'committee';
export type GovernanceRole = WalletGovernanceRole | OfflineRole;
export type GovernanceIdentity = { role: GovernanceRole; credential: string };
/** The pool a delegator's wallet is staked with; labels are null when its metadata is missing. */
export type SessionPool = {
  id: string;
  name: string | null;
  ticker: string | null;
};
export type GovernanceSession = GovernanceIdentity & {
  expiresAt: string;
  delegatedTo?: string;
  /** A delegator's DRep by name, null when it has none. */
  drepName?: string | null;
  /** A delegator's pool, null when the wallet is not staked with one. */
  pool?: SessionPool | null;
};

type Challenge = GovernanceIdentity & {
  challengeId: string;
  dataHex: string;
  networkId: number;
};

export type OfflineGovernanceChallenge = Challenge & { signingAddress: string };
type GovernanceProof = { signature: string; signatureKey: string };

export function walletSupportsGovernance(wallet: CardanoApiWallet) {
  return typeof wallet.cip95?.signData === 'function';
}

/** The role's credential and the address its CIP-95 key signs with, read together. */
async function readRoleKey(
  wallet: CardanoApiWallet,
  role: WalletGovernanceRole,
) {
  if ((await wallet.getNetworkId()) !== CONFIGURED_NETWORK_ID)
    throw new Error('wrong_network');
  if (!walletSupportsGovernance(wallet)) throw new Error('cip95_required');
  if (role === 'drep') {
    const { dRepID, dRepIDBech32 } = await getPubDRepID(wallet);
    if (!dRepID || !dRepIDBech32) throw new Error('wallet_credential_missing');
    return { credential: dRepIDBech32, signingAddress: dRepID };
  }
  const [rewardAddress] = await wallet.getRewardAddresses();
  if (!rewardAddress) throw new Error('wallet_credential_missing');
  return {
    credential: addressHexToBech32(rewardAddress),
    signingAddress: rewardAddress,
  };
}

export async function readGovernanceIdentity(
  wallet: CardanoApiWallet,
  role: WalletGovernanceRole,
): Promise<GovernanceIdentity> {
  const { credential } = await readRoleKey(wallet, role);
  return { role, credential };
}

async function requestChallenge(identity: GovernanceIdentity) {
  const { data: challenge } = await axiosInstance.post<Challenge>(
    '/auth/governance/challenge',
    identity,
  );
  if (
    challenge.role !== identity.role ||
    challenge.credential !== identity.credential ||
    challenge.networkId !== CONFIGURED_NETWORK_ID ||
    !/^(?:[0-9a-f]{2})+$/i.test(challenge.dataHex)
  )
    throw new Error('invalid_challenge');
  return challenge;
}

export function requestRoleChallenge(role: OfflineRole, credential: string) {
  return requestChallenge({ role, credential });
}

export async function getVerifiedRoles() {
  return (
    await axiosInstance.get<GovernanceSession[]>('/auth/governance/roles')
  ).data;
}

export async function switchGovernanceRole(role: GovernanceRole) {
  return (
    await axiosInstance.post<GovernanceSession>(
      '/auth/governance/roles/switch',
      { role },
    )
  ).data;
}

export async function verifyGovernanceProof(
  { role, credential, challengeId }: Challenge,
  { signature, signatureKey }: GovernanceProof,
) {
  const { data: session } = await axiosInstance.post<GovernanceSession>(
    '/auth/governance/login',
    { role, credential, challengeId, signature, signatureKey },
  );
  return session;
}

/** A DRep id's 28-byte key hash, accepting both CIP-105 and CIP-129 (`22` header) forms. */
function drepKeyHash(drepId: string): string | undefined {
  if (!drepId.startsWith('drep1')) return undefined;
  let hash: string;
  try {
    hash = fromBech32ToHex(drepId);
  } catch {
    return undefined;
  }
  if (hash.length === 58 && hash.startsWith('22')) hash = hash.slice(2);
  return /^[0-9a-f]{56}$/.test(hash) ? hash : undefined;
}

/** Whether a verified role belongs to the site account that is signed in now. */
export function sessionMatchesAccount(
  session: GovernanceIdentity,
  account: { stakeAddress?: string; drepId?: string | null },
): boolean {
  if (session.role === 'delegator')
    return session.credential === account.stakeAddress;
  const sessionHash = drepKeyHash(session.credential);
  return Boolean(
    sessionHash &&
    account.drepId &&
    drepKeyHash(account.drepId) === sessionHash,
  );
}

export async function requestOfflineGovernanceChallenge(
  role: WalletGovernanceRole,
  accountCredential: string,
): Promise<OfflineGovernanceChallenge> {
  let credential = accountCredential;
  let signingAddress = credential;
  if (role === 'drep') {
    const hash = drepKeyHash(credential);
    if (!hash) throw new Error('wallet_credential_missing');
    credential = drepKeyHashToBech32(hash);
    // Cardano Signer expects an address; the verifier accepts this CIP-19
    // enterprise header for the same DRep key hash on the configured network.
    signingAddress = addressHexToBech32(`6${CONFIGURED_NETWORK_ID}${hash}`);
  } else if (networkIdFromRewardAddress(credential) !== CONFIGURED_NETWORK_ID) {
    throw new Error('wrong_network');
  }
  return { ...(await requestChallenge({ role, credential })), signingAddress };
}

export async function signInForGovernance(
  wallet: CardanoApiWallet,
  role: WalletGovernanceRole,
  account?: { stakeAddress: string; signal: AbortSignal },
): Promise<GovernanceSession> {
  const { credential, signingAddress } = await readRoleKey(wallet, role);
  const assertCurrent = async () => {
    account?.signal.throwIfAborted();
    if ((await readGovernanceIdentity(wallet, role)).credential !== credential)
      throw new Error('account_changed');
    if (account) {
      const stake = await readGovernanceIdentity(wallet, 'delegator');
      if (stake.credential !== account.stakeAddress)
        throw new Error('account_changed');
      account.signal.throwIfAborted();
    }
  };
  await assertCurrent();
  const challenge = await requestChallenge({ role, credential });
  await assertCurrent();
  const { key, signature } = await wallet.cip95!.signData(
    signingAddress,
    challenge.dataHex,
  );
  await assertCurrent();
  const session = await verifyGovernanceProof(challenge, {
    signature,
    signatureKey: key,
  });
  try {
    await assertCurrent();
  } catch (error) {
    await endGovernanceSession();
    throw error;
  }
  return session;
}

export async function getGovernanceSession() {
  const { data } = await axiosInstance.get<GovernanceSession>(
    '/auth/governance/session',
  );
  return data;
}

export async function endGovernanceSession() {
  await axiosInstance.delete('/auth/governance/session');
}
