import { requestBrowserWalletChallenge } from '@/services/requests/browserWalletChallenge';
import { createWalletSession } from '../walletSession';
import { walletMessageSigner } from '@/auth/walletMessageSigner';
import { clearLegacyGovtoolStorage } from '../govtoolStorage';
import type { BrowserWallet } from '@meshsdk/core';
import {
  AuthenticationProvider,
  AccountInfo,
  AuthResult,
  WalletConnectOptions,
  WalletAuthStep,
} from '../../../types/auth';
import { CardanoApiWallet } from '@/models/wallet';
import {
  fromBech32ToHex,
  getItemFromLocalStorage,
  removeItemFromLocalStorage,
  setItemToLocalStorage,
  WALLET_LS_KEY,
} from '@/lib';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { getDRepRegStatus } from '@/services/requests/getDRepRegStatus';

const WALLET_WAIT_MS = 3000;

/** Resolves once the named CIP-30 extension is on window.cardano, or after a few seconds. */
export async function waitForWallet(
  name: string,
  signal?: AbortSignal,
  timeoutMs = WALLET_WAIT_MS,
) {
  const deadline = Date.now() + timeoutMs;
  while (
    typeof window !== 'undefined' &&
    !window.cardano?.[name] &&
    !signal?.aborted &&
    Date.now() < deadline
  )
    await new Promise((resolve) => setTimeout(resolve, 100));
}

export class CardanoMeshProvider implements AuthenticationProvider {
  private connected: boolean = false;
  private accountInfo: AccountInfo | null = null;
  private connectionAttempt = 0;

  supportsMessageSigning = true;
  supportsColdWallet = false;

  async connect(
    input: string | WalletConnectOptions,
    params?: Pick<WalletConnectOptions, 'silent' | 'signal' | 'onProgress'>,
  ): Promise<AuthResult> {
    const options: WalletConnectOptions =
      typeof input === 'string' ? { walletName: input, ...params } : input;
    const { walletName, signal, onProgress } = options;
    const attempt = ++this.connectionAttempt;
    let step: WalletAuthStep = 'connecting';
    const checkCancelled = () => {
      signal?.throwIfAborted();
      if (attempt !== this.connectionAttempt)
        throw new Error('Superseded connection');
    };
    const isDeclined = (error: unknown) => {
      let code =
        error && typeof error === 'object' && 'code' in error
          ? error.code
          : undefined;
      // Mesh wraps CIP-30 enable errors in this exact envelope, losing the code property.
      if (error instanceof Error) {
        const wrapped = error.message.match(
          /^\[BrowserWallet\] An error occurred during enable: (.+)\.$/,
        );
        if (wrapped) {
          try {
            code = JSON.parse(wrapped[1])?.code;
          } catch {}
        }
      }
      return code === -3 || (step === 'signing' && code === 3);
    };
    try {
      checkCancelled();
      onProgress?.({ step });
      if (typeof window === 'undefined') {
        throw new Error('Connection must be initiated from the browser');
      }

      const { BrowserWallet } = await import('@meshsdk/core');

      let wallet: BrowserWallet;
      try {
        wallet = await BrowserWallet.enable(walletName, [{ cip: 95 }]);
      } catch (e) {
        if (isDeclined(e)) throw e;
        checkCancelled();
        wallet = await BrowserWallet.enable(walletName);
      }

      checkCancelled();
      if (!wallet) {
        throw new Error(`Failed to enable wallet: ${walletName}`);
      }
      const network = await wallet.getNetworkId();
      checkCancelled();

      if (network !== CONFIGURED_NETWORK_ID) {
        await this.disconnect();
        return {
          success: false,
          outcome: {
            kind: 'wrong_network',
            walletNetwork: network,
            expectedNetwork: CONFIGURED_NETWORK_ID,
          },
        };
      }

      const extension = window.cardano[walletName];
      let walletApi: CardanoApiWallet;
      if (extension.supportedExtensions?.some(({ cip }) => cip === 95)) {
        try {
          walletApi = await extension.enable({ extensions: [{ cip: 95 }] });
        } catch (error) {
          if (isDeclined(error)) throw error;
          checkCancelled();
          walletApi = await extension.enable();
        }
      } else {
        walletApi = await extension.enable();
      }
      checkCancelled();
      const info = await this.fetchAccountInfo(wallet, walletApi, {
        ...options,
        onSigning: (stakeAddress: string) => {
          checkCancelled();
          step = 'signing';
          onProgress?.({ step, stakeAddress });
        },
      });
      checkCancelled();
      this.accountInfo = info;
      this.connected = true;

      setItemToLocalStorage(`${WALLET_LS_KEY}_name`, walletName);

      return {
        success: true,
        accountInfo: info,
        walletApi,
      };
    } catch (error) {
      if (attempt === this.connectionAttempt) {
        // A silent reconnect keeps the saved wallet so the next load can try again.
        if (options.silent) {
          this.connected = false;
          this.accountInfo = null;
        } else await this.disconnect();
      }
      if (signal?.aborted || attempt !== this.connectionAttempt)
        return { success: false, outcome: { kind: 'cancelled' } };
      const errorMessage =
        error instanceof Error
          ? error.message
          : error && typeof error === 'object'
            ? JSON.stringify(error)
            : String(error);

      return {
        success: false,
        outcome: isDeclined(error)
          ? { kind: 'declined', step }
          : { kind: 'failed' },
        error:
          errorMessage === 'undefined'
            ? 'Unknown wallet error (connection rejected or timed out)'
            : errorMessage,
      };
    }
  }

  async reconnect(params?: any): Promise<AuthResult> {
    const savedName = getItemFromLocalStorage(`${WALLET_LS_KEY}_name`);
    if (savedName) {
      // Extensions inject window.cardano after the page starts, often after hydration.
      await waitForWallet(savedName, params?.signal);
      return this.connect(savedName, params);
    }
    return { success: false, error: 'No saved wallet found' };
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    this.accountInfo = null;
    removeItemFromLocalStorage(`${WALLET_LS_KEY}_name`);
    removeItemFromLocalStorage(`${WALLET_LS_KEY}_stake_key`);
    clearLegacyGovtoolStorage();
  }

  isConnected(): boolean {
    return this.connected;
  }

  async getAccountInfo(): Promise<AccountInfo | null> {
    return this.accountInfo;
  }

  private async fetchAccountInfo(
    wallet: BrowserWallet,
    walletApi: CardanoApiWallet,
    params: WalletConnectOptions & {
      onSigning: (stakeAddress: string) => void;
    },
  ): Promise<AccountInfo> {
    const { convertAddressToBech32 } = await import('@/lib');

    const rawAddress = await walletApi.getChangeAddress();

    let address = '';
    try {
      address = convertAddressToBech32(rawAddress);
    } catch (e) {
      console.error(
        `[MeshProvider] Failed to convert change address: ${rawAddress}`,
        e,
      );
      throw new Error(`Invalid change address: ${String(e)}`);
    }

    const balance = await wallet.getLovelace();
    const hexRewardAddresses = await walletApi.getRewardAddresses();

    if (!hexRewardAddresses || hexRewardAddresses.length === 0) {
      throw new Error('No reward addresses found in wallet');
    }

    let stakeKeyHex = hexRewardAddresses[0];
    let stakeKeyBech32 = '';

    try {
      stakeKeyBech32 = convertAddressToBech32(stakeKeyHex);
    } catch (e) {
      console.error(
        `[MeshProvider] Failed to convert stake address: ${stakeKeyHex}`,
        e,
      );
      throw new Error(`Invalid stake address: ${String(e)}`);
    }

    // CIP-95 specific data
    const dRepKey = await walletApi.cip95?.getPubDRepKey?.();
    const dRepIDBech32 = dRepKey ? await this.getDRepIdentifier(walletApi) : '';

    const registeredStakeKeys =
      (await walletApi.cip95?.getRegisteredPubStakeKeys?.()) || [];

    // Fetch DRep registration status from backend
    let dRepRegistration = null;
    if (dRepIDBech32 && dRepIDBech32.includes('1')) {
      dRepRegistration = await getDRepRegStatus(dRepIDBech32);
    }

    // Backend authentication credentials
    let loginCredentials = null;

    if (!params?.silent) {
      const challenge = await requestBrowserWalletChallenge(
        stakeKeyBech32,
        params.signal,
      );
      if (
        challenge.stakeAddress !== stakeKeyBech32 ||
        challenge.networkId !== CONFIGURED_NETWORK_ID
      ) {
        throw new Error('Challenge does not match the connected wallet');
      }

      params?.signal?.throwIfAborted();
      params?.onSigning?.(stakeKeyBech32);
      // Sign using the low-level API with the hex address
      const signingSession = createWalletSession(
        walletApi,
        stakeKeyBech32,
        CONFIGURED_NETWORK_ID,
        () => undefined,
      );
      try {
        const sign = walletMessageSigner(signingSession.api);
        if (!sign) throw new Error('Wallet does not support message signing');
        const signedData = await sign(stakeKeyHex, challenge.dataHex);
        loginCredentials = {
          challengeId: challenge.challengeId,
          signature: signedData.signature,
          key: signedData.key,
        };
      } finally {
        signingSession.stop();
      }
    }

    return {
      address: '',
      addressBech32: address,
      stakeKey: stakeKeyHex,
      stakeKeyBech32: stakeKeyBech32,
      registeredStakeKeysListState: registeredStakeKeys,
      balance: balance,
      loginCredentials,
      dRepInfo: {
        isDRep: !!dRepRegistration?.registered,
        dRepId:
          dRepIDBech32 && dRepIDBech32.includes('1')
            ? fromBech32ToHex(dRepIDBech32)
            : null,
        dRepIdBech32: dRepIDBech32,
        votingPower: dRepRegistration?.voting_power || '0',
        delegatedTo: dRepRegistration?.delegated_to || '',
      },
    };
  }

  private async getDRepIdentifier(
    walletApi: CardanoApiWallet,
  ): Promise<string> {
    try {
      const { getPubDRepID } = await import('@/lib');
      const dRepIDs = await getPubDRepID(walletApi);
      return dRepIDs.dRepIDBech32;
    } catch (e) {
      console.error('Error getting DRep ID:', e);
      return '';
    }
  }
}
