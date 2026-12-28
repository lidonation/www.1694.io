import { CONFIGURED_NETWORK_ID } from '@/constants';
import {
  addressHexToBech32,
  addressBech32ToHex,
  drepKeyHash,
  drepKeyHashToBech32,
  ed25519KeyHash,
  networkIdFromRewardAddress,
} from '@/lib/cardano/address';
import type { CardanoApiWallet } from '@/models/wallet';
import axiosInstance from '@/services/axiosInstance';
import { authService } from './authService';
import { walletMessageSigner } from '@/auth/walletMessageSigner';

export type WalletGovernanceRole =
  'drep' | 'delegator' | 'stakeholder' | 'keyholder';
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
  linkedAccount?: boolean;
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
  if (role === 'keyholder') {
    const signingAddress = await wallet.getChangeAddress();
    const header = Number.parseInt(signingAddress.slice(0, 2), 16);
    if (
      ![0, 2, 6].includes(header >> 4) ||
      (header & 15) !== CONFIGURED_NETWORK_ID
    )
      throw new Error('wallet_credential_missing');
    return { credential: addressHexToBech32(signingAddress), signingAddress };
  }
  if (role !== 'stakeholder' && !walletSupportsGovernance(wallet))
    throw new Error('cip95_required');
  if (role === 'drep') {
    const key = await wallet.cip95?.getPubDRepKey?.().catch(() => undefined);
    if (!key || !/^[0-9a-f]{64}$/i.test(key))
      throw new Error('wallet_credential_missing');
    const hash = ed25519KeyHash(key);
    return { credential: drepKeyHashToBech32(hash), signingAddress: hash };
  }
  const [rewardAddress] = await wallet.getRewardAddresses();
  if (
    !rewardAddress ||
    (role === 'stakeholder' && !/^e[01][0-9a-f]{56}$/i.test(rewardAddress))
  )
    throw new Error('wallet_credential_missing');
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
  rememberMe = false,
) {
  const { data: session } = await axiosInstance.post<GovernanceSession>(
    '/auth/governance/login',
    { role, credential, challengeId, signature, signatureKey, rememberMe },
  );
  return session;
}

/** Whether a verified role belongs to the site account that is signed in now. */
export function sessionMatchesAccount(
  session: GovernanceIdentity,
  account: { stakeAddress?: string; drepId?: string | null },
): boolean {
  if (session.role === 'delegator' || session.role === 'stakeholder')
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
  } else if (role === 'keyholder') {
    const hex = addressBech32ToHex(credential);
    if (!/^[0246]/.test(hex) || addressHexToBech32(hex) !== credential)
      throw new Error('wallet_credential_missing');
    if (Number(hex[1]) !== CONFIGURED_NETWORK_ID)
      throw new Error('wrong_network');
  } else if (networkIdFromRewardAddress(credential) !== CONFIGURED_NETWORK_ID) {
    throw new Error('wrong_network');
  }
  return { ...(await requestChallenge({ role, credential })), signingAddress };
}

let roleWallet:
  { identity: GovernanceIdentity; api: CardanoApiWallet } | undefined;

export function getRoleWallet(identity: GovernanceIdentity) {
  return roleWallet?.identity.role === identity.role &&
    roleWallet.identity.credential === identity.credential
    ? roleWallet.api
    : undefined;
}

export async function signInForGovernance(
  wallet: CardanoApiWallet,
  role: WalletGovernanceRole,
  account?: {
    stakeAddress?: string;
    signal: AbortSignal;
    expectedCredential?: string;
  },
  rememberMe = false,
): Promise<GovernanceSession> {
  const { credential, signingAddress } = await readRoleKey(wallet, role);
  if (account?.expectedCredential && credential !== account.expectedCredential)
    throw new Error('account_changed');
  const assertCurrent = async () => {
    account?.signal.throwIfAborted();
    if ((await readGovernanceIdentity(wallet, role)).credential !== credential)
      throw new Error('account_changed');
    if (account?.stakeAddress) {
      const stake = await readGovernanceIdentity(wallet, 'stakeholder');
      if (stake.credential !== account.stakeAddress)
        throw new Error('account_changed');
    }
    // The DRep-only flow has no stake address, but cancellation still applies.
    account?.signal.throwIfAborted();
  };
  await assertCurrent();
  const challenge = await requestChallenge({ role, credential });
  await assertCurrent();
  const sign = walletMessageSigner(
    wallet,
    role === 'delegator' || role === 'drep' ? 'require-cip95' : 'prefer-cip95',
  );
  if (!sign) throw new Error('wallet_credential_missing');
  const { key, signature } = await sign(signingAddress, challenge.dataHex);
  await assertCurrent();
  const session = await verifyGovernanceProof(
    challenge,
    { signature, signatureKey: key },
    rememberMe,
  );
  try {
    await assertCurrent();
  } catch (error) {
    await endGovernanceSession();
    throw error;
  }
  roleWallet = { identity: session, api: wallet };
  return session;
}

/** Null when the browser sends no role cookie; one the API refuses rejects with 401. */
export async function getGovernanceSession() {
  const { data } = await axiosInstance.get<GovernanceSession | ''>(
    '/auth/governance/session',
  );
  return data || null;
}

export async function endGovernanceSession() {
  roleWallet = undefined;
  await axiosInstance.delete('/auth/governance/session');
  authService.unwatchBrowserRole();
}
