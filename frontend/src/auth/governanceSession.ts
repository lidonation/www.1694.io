import { CONFIGURED_NETWORK_ID } from '@/constants';
import { addressHexToBech32 } from '@/lib/cardano/address';
import { getPubDRepID } from '@/lib/getDrepId';
import type { CardanoApiWallet } from '@/models/wallet';
import axiosInstance from '@/services/axiosInstance';

export type GovernanceRole = 'drep' | 'delegator';
export type GovernanceIdentity = { role: GovernanceRole; credential: string };
export type GovernanceSession = GovernanceIdentity & {
  expiresAt: string;
  delegatedTo?: string;
};

type Challenge = GovernanceIdentity & {
  challengeId: string;
  dataHex: string;
  networkId: number;
};

export function walletSupportsGovernance(wallet: CardanoApiWallet) {
  return typeof wallet.cip95?.signData === 'function';
}

/** The role's credential and the address its CIP-95 key signs with, read together. */
async function readRoleKey(wallet: CardanoApiWallet, role: GovernanceRole) {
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
  role: GovernanceRole,
): Promise<GovernanceIdentity> {
  const { credential } = await readRoleKey(wallet, role);
  return { role, credential };
}

export async function signInForGovernance(
  wallet: CardanoApiWallet,
  role: GovernanceRole,
): Promise<GovernanceSession> {
  const { credential, signingAddress } = await readRoleKey(wallet, role);
  const identity = { role, credential };
  const { data: challenge } = await axiosInstance.post<Challenge>(
    '/auth/governance/challenge',
    identity,
  );
  if (
    challenge.role !== role ||
    challenge.credential !== credential ||
    challenge.networkId !== CONFIGURED_NETWORK_ID
  )
    throw new Error('invalid_challenge');
  const assertCurrent = async () => {
    if ((await readGovernanceIdentity(wallet, role)).credential !== credential)
      throw new Error('account_changed');
  };
  await assertCurrent();
  const { key, signature } = await wallet.cip95!.signData(
    signingAddress,
    challenge.dataHex,
  );
  await assertCurrent();
  const { data: session } = await axiosInstance.post<GovernanceSession>(
    '/auth/governance/login',
    {
      ...identity,
      challengeId: challenge.challengeId,
      signature,
      signatureKey: key,
    },
  );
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
