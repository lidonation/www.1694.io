import {
  ACTIVE_PROVIDER_LS_KEY,
  getItemFromLocalStorage,
  removeItemFromLocalStorage,
  setItemToLocalStorage,
} from '@/lib';
import {
  AuthenticationProvider,
  AuthResult,
  AccountInfo,
  AuthMethod,
  UnifiedLoginDto,
} from '../../types/auth';
import { CardanoApiWallet } from '@/models/wallet';
import { signerErrorCode } from './cardanoSigner';
import { userLogin } from '@/services/requests/userLogin';
import { LOGIN_TOKEN_1694 } from '@/constants/storage';

function awaitAuthOperation<T>(
  operation: Promise<T>,
  signal?: AbortSignal,
): Promise<T | undefined> {
  if (!signal) return operation;
  return new Promise((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener('abort', abort);
      resolve(undefined);
    };
    signal.addEventListener('abort', abort, { once: true });
    operation.then(
      (result) => {
        signal.removeEventListener('abort', abort);
        resolve(result);
      },
      (error) => {
        signal.removeEventListener('abort', abort);
        reject(error);
      },
    );
    if (signal.aborted) abort();
  });
}

/**
 * Service that coordinates different authentication providers
 */
export class AuthenticationService {
  private providers: Record<string, AuthenticationProvider> = {};
  private authenticationAttempt = 0;
  private activeProvider: AuthMethod | null = null;
  private walletApi: CardanoApiWallet | undefined = undefined;

  /**
   * Register an authentication provider
   * @param name Unique identifier for the provider
   * @param provider Implementation of AuthenticationProvider
   */
  registerProvider(name: string, provider: AuthenticationProvider): void {
    this.providers[name] = provider;
  }

  /**
   * Get all registered providers
   * @returns Record of provider names and instances
   */
  getProviders(): Record<string, AuthenticationProvider> {
    return this.providers;
  }

  /**
   * Authenticate with a specific provider
   * @param providerName The name of the provider to use
   * @param params Optional parameters for the provider
   * @returns Authentication result
   */
  async authenticate(providerName: string, params?: any): Promise<AuthResult> {
    const provider = this.providers[providerName];
    if (!provider) {
      return { success: false, error: `Provider ${providerName} not found` };
    }

    const attempt = ++this.authenticationAttempt;
    const cancelled = () =>
      params?.signal?.aborted || attempt !== this.authenticationAttempt;
    try {
      const result = await awaitAuthOperation(
        provider.connect(params),
        params?.signal,
      );
      if (!result || cancelled()) {
        if (attempt === this.authenticationAttempt) await provider.disconnect();
        return { success: false, outcome: { kind: 'cancelled' } };
      }
      if (!result.success) return result;
      params?.onProgress?.({
        step: 'verifying',
        stakeAddress: result.accountInfo?.stakeKeyBech32,
      });
      const loginRes = await awaitAuthOperation(
        this.login({
          signature: result.accountInfo.loginCredentials.signature,
          signatureKey: result.accountInfo.loginCredentials.key,
          stakeKey: result.accountInfo.stakeKeyBech32,
          method: providerName as AuthMethod,
          ...(providerName === AuthMethod.CARDANO_SIGNER
            ? { challengeId: params?.challenge?.challengeId }
            : {}),
        }),
        params?.signal,
      );
      if (!loginRes || cancelled()) {
        if (attempt === this.authenticationAttempt) await provider.disconnect();
        return { success: false, outcome: { kind: 'cancelled' } };
      }
      if (!loginRes.success) {
        await provider.disconnect();
        return {
          success: false,
          outcome: { kind: 'verification_failed' },
          ...(providerName === AuthMethod.CARDANO_SIGNER
            ? { errorCode: signerErrorCode(loginRes.error) }
            : {}),
        };
      }
      setItemToLocalStorage(LOGIN_TOKEN_1694, loginRes.response.access_token);
      this.setActiveProvider(providerName);
      if (result.walletApi) {
        this.walletApi = result.walletApi;
      }
      return result;
    } catch (error) {
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : typeof error === 'object'
              ? JSON.stringify(error)
              : String(error),
      };
    }
  }

  /**
   * Login with a specific provider
   * @param providerName The name of the provider to use
   * @param params Optional parameters for the provider
   * @returns Login Result (JWT)
   */

  private async login(loginDto: UnifiedLoginDto) {
    try {
      const response = await userLogin(loginDto);
      return {
        success: true,
        response,
        error: null,
      };
    } catch (error) {
      return {
        success: false,
        error,
      };
    }
  }
  /**
   * Get the currently active provider name
   * @returns Provider name or null if none active
   */
  getActiveProviderName(): AuthMethod | null {
    return this.activeProvider;
  }

  getWalletApi(): CardanoApiWallet | undefined {
    return this.walletApi;
  }

  async reconnect(): Promise<AuthResult> {
    const lastProvider = getItemFromLocalStorage(ACTIVE_PROVIDER_LS_KEY);
    const { decodeToken } = await import('@/lib');
    const existingToken = getItemFromLocalStorage(LOGIN_TOKEN_1694);
    let isTokenValid = false;

    if (existingToken) {
      const { isExpired } = decodeToken(existingToken);
      isTokenValid = !isExpired;
    }

    if (lastProvider && this.providers[lastProvider]) {
      const provider = this.providers[lastProvider];

      if (provider.reconnect) {
        try {
          const result = await provider.reconnect({ silent: isTokenValid });

          if (result.success) {
            this.setActiveProvider(lastProvider);
            if (result.walletApi) {
              this.walletApi = result.walletApi;
            }

            if (!isTokenValid && result.accountInfo?.loginCredentials) {
              const loginRes = await this.login({
                signature: result.accountInfo.loginCredentials.signature!,
                signatureKey: result.accountInfo.loginCredentials.key!,
                stakeKey: result.accountInfo.stakeKeyBech32!,
                method: lastProvider as AuthMethod,
              });
              if (loginRes.success) {
                setItemToLocalStorage(
                  LOGIN_TOKEN_1694,
                  loginRes.response.access_token,
                );
              }
            }

            return result;
          }
        } catch (error) {
          console.error(`Error reconnecting with ${lastProvider}:`, error);
        }
      }
    }

    return {
      success: false,
      error: 'Could not reconnect with the last provider',
    };
  }

  /**
   * Get the currently active provider
   * @returns Provider instance or null if none active
   */
  getActiveProvider(): AuthenticationProvider | null {
    if (!this.activeProvider) return null;
    return this.providers[this.activeProvider];
  }

  /**
   * Get current account information
   * @returns Account info or null if not connected
   */
  async getAccountInfo(): Promise<AccountInfo | null> {
    const provider = this.getActiveProvider();
    if (!provider) return null;
    return provider.getAccountInfo();
  }

  /**
   * Check if currently connected
   * @returns Boolean indicating connection status
   */
  isConnected(): boolean {
    const provider = this.getActiveProvider();
    return provider ? provider.isConnected() : false;
  }

  private setActiveProvider(providerName: string) {
    this.activeProvider = providerName as AuthMethod;
    setItemToLocalStorage(ACTIVE_PROVIDER_LS_KEY, providerName);
  }

  /**
   * Disconnect the active provider
   */
  async disconnect(): Promise<void> {
    if (!this.activeProvider) return;
    await this.providers[this.activeProvider].disconnect();
    this.activeProvider = null;
    removeItemFromLocalStorage(ACTIVE_PROVIDER_LS_KEY);
    removeItemFromLocalStorage(LOGIN_TOKEN_1694);
  }
}

// Create a singleton instance for global use
export const authService = new AuthenticationService();
