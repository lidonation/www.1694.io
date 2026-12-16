import { CONFIGURED_NETWORK_ID } from '@/constants';
import {
  addressHexToBech32,
  drepKeyHashToBech32,
  ed25519KeyHash,
  networkIdFromRewardAddress,
} from '@/lib/cardano/address';
import type { CardanoApiWallet } from '@/models/wallet';
import axiosInstance from '@/services/axiosInstance';
import { walletMessageSigner } from '@/auth/walletMessageSigner';
import {
  readGovernanceIdentity,
  walletSupportsGovernance,
} from './governanceSession';

export type BrowserRoleProbe = {
  api: CardanoApiWallet;
  stakeAddress?: string;
  delegator?: string;
  drep?: string;
  stakeholder?: string;
  keyholder?: string;
  failed: boolean;
};

export async function probeWalletRoles(walletId: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const extension = window.cardano[walletId];
  let api: CardanoApiWallet;
  try {
    api = await extension.enable({ extensions: [{ cip: 95 }] });
  } catch (error) {
    signal.throwIfAborted();
    if (
      typeof error === 'object' &&
      error &&
      'code' in error &&
      error.code === -3
    )
      throw error;
    // Match account sign-in: a rejected extension need not prevent CIP-30 use.
    api = await extension.enable();
  }
  signal.throwIfAborted();
  const network = await api.getNetworkId();
  signal.throwIfAborted();
  if (network !== CONFIGURED_NETWORK_ID) return { network } as const;

  const roles: BrowserRoleProbe = { api, failed: false };
  const supportsRoles = walletSupportsGovernance(api);
  const canSign = Boolean(walletMessageSigner(api));
  const registered = async (id: string) => {
    const { data } = await axiosInstance.get<{ registered: boolean }>(
      `/dreps/${id}/is-registered`,
      { signal },
    );
    return data?.registered === true;
  };
  const checks = await Promise.allSettled([
    (async () => {
      if (typeof api.getChangeAddress !== 'function' || !canSign) return;
      try {
        roles.keyholder = (
          await readGovernanceIdentity(api, 'keyholder')
        ).credential;
      } catch {
        // A wallet without a supported payment address can still prove other roles.
      }
    })(),
    (async () => {
      const [address] = await api.getRewardAddresses();
      if (!address || !/^e[01][0-9a-f]{56}$/i.test(address)) return;
      const stakeAddress = addressHexToBech32(address);
      if (networkIdFromRewardAddress(stakeAddress) !== network) return;
      roles.stakeAddress = stakeAddress;
      if (canSign) roles.stakeholder = stakeAddress;
      if (!supportsRoles) return;
      const { data } = await axiosInstance.get<{ drep_raw: string } | null>(
        `/voters/${stakeAddress}/delegation`,
        { signal },
      );
      const target = data?.drep_raw;
      if (
        target &&
        /^drep(?:_script)?1[0-9a-z]+$/i.test(target) &&
        (await registered(target))
      )
        roles.delegator = stakeAddress;
    })(),
    (async () => {
      if (!supportsRoles) return;
      const key = await api.cip95?.getPubDRepKey?.();
      if (!key || !/^[0-9a-f]{64}$/i.test(key)) return;
      const id = drepKeyHashToBech32(ed25519KeyHash(key));
      if (await registered(id)) roles.drep = id;
    })(),
  ]);
  signal.throwIfAborted();
  roles.failed = checks.some(({ status }) => status === 'rejected');
  return { roles } as const;
}
