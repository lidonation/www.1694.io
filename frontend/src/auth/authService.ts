import { setDraftOwner } from '@/lib/accountDrafts';
import { clearLegacyGovtoolStorage } from './govtoolStorage';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { createWalletSession, type WalletSessionChange } from './walletSession';
import {
  ACTIVE_PROVIDER_LS_KEY,
  WALLET_LS_KEY,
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
import { getAuthSession, logoutSession } from '@/services/requests/authSession';
import { drepKeyHash } from '@/lib/cardano/address';

function applyLinkedDrep(account: AccountInfo, id: string) {
  const hash = drepKeyHash(id);
  if (!hash) return;
  account.dRepInfo = {
    ...account.dRepInfo,
    isDRep: true,
    dRepId: hash,
    dRepIdBech32: id,
    dRepKeyHash: hash,
  };
}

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
  private sessionMutation: Promise<unknown> = Promise.resolve();

  private mutateSession<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.sessionMutation.then(operation, operation);
    this.sessionMutation = result.catch(() => undefined);
    return result;
  }
  private session?: ReturnType<typeof createWalletSession>;
  private stopBrowserRoleWatch?: () => void;
  private sessionListeners = new Set<(change: WalletSessionChange) => void>();

  onWalletSessionChange(listener: (change: WalletSessionChange) => void) {
    this.sessionListeners.add(listener);
    return () => {
      this.sessionListeners.delete(listener);
    };
  }

  watchBrowserRole(
    wallet: CardanoApiWallet,
    stakeAddress: string,
    matchesIdentity: () => Promise<boolean>,
    clearRole: () => void,
  ) {
    this.unwatchBrowserRole();
    const guard = createWalletSession(
      wallet,
      stakeAddress,
      CONFIGURED_NETWORK_ID,
      (change) => {
        clearRole();
        this.walletChanged(change);
      },
      matchesIdentity,
    );
    this.stopBrowserRoleWatch = guard.stop;
    guard.observe();
  }

  unwatchBrowserRole() {
    this.stopBrowserRoleWatch?.();
    this.stopBrowserRoleWatch = undefined;
  }

  private walletChanged(change: WalletSessionChange) {
    const walletId = getItemFromLocalStorage(`${WALLET_LS_KEY}_name`);
    void this.disconnect().catch(() => undefined);
    for (const listener of this.sessionListeners)
      listener({ ...change, walletId });
  }

  private async prepareWalletSession(result: AuthResult, providerName: string) {
    if (providerName !== AuthMethod.HOT_WALLET) return undefined;
    if (!result.walletApi || !result.accountInfo?.stakeKeyBech32)
      throw new Error('Wallet identity unavailable');
    const session = createWalletSession(
      result.walletApi,
      result.accountInfo.stakeKeyBech32,
      CONFIGURED_NETWORK_ID,
      (change) => {
        if (this.session !== session) return;
        this.walletChanged(change);
      },
    );
    await session.check();
    return session;
  }

  private activateSession(
    session: ReturnType<typeof createWalletSession> | undefined,
  ) {
    this.session?.stop();
    this.session = session;
    this.walletApi = session?.api;
    session?.observe();
  }
  /** Forget the in-memory wallet without ending the server session or the saved wallet choice. */
  private releaseLocally(attempt: number) {
    if (attempt !== this.authenticationAttempt) return;
    this.session?.stop();
    this.session = undefined;
    this.walletApi = undefined;
    this.activeProvider = null;
  }

  private async discardAuthentication(providerName: string, attempt: number) {
    if (attempt !== this.authenticationAttempt) return;
    const provider = this.providers[providerName];
    const active = this.getActiveProvider();
    const disconnecting = this.disconnect().catch(() => undefined);
    const providerDisconnecting =
      provider !== active
        ? Promise.resolve(provider?.disconnect()).catch(() => undefined)
        : Promise.resolve();
    void disconnecting;
    await providerDisconnecting;
  }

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
        await this.discardAuthentication(providerName, attempt);
        return { success: false, outcome: { kind: 'cancelled' } };
      }
      if (!result.success) {
        await this.discardAuthentication(providerName, attempt);
        return result;
      }
      params?.onProgress?.({
        step: 'verifying',
        stakeAddress: result.accountInfo?.stakeKeyBech32,
      });
      const loginRes = await awaitAuthOperation(
        this.login(
          {
            signature: result.accountInfo.loginCredentials.signature,
            signatureKey: result.accountInfo.loginCredentials.key,
            stakeKey: result.accountInfo.stakeKeyBech32,
            method: providerName as AuthMethod,
            rememberMe: params?.rememberMe === true,
            challengeId:
              providerName === AuthMethod.CARDANO_SIGNER
                ? params?.challenge?.challengeId
                : result.accountInfo.loginCredentials.challengeId,
          },
          attempt,
        ),
        params?.signal,
      );
      if (!loginRes || cancelled()) {
        await this.discardAuthentication(providerName, attempt);
        return { success: false, outcome: { kind: 'cancelled' } };
      }
      if (!loginRes.success) {
        await this.discardAuthentication(providerName, attempt);
        return {
          success: false,
          outcome: { kind: 'verification_failed' },
          ...(providerName === AuthMethod.CARDANO_SIGNER
            ? { errorCode: signerErrorCode(loginRes.error) }
            : {}),
        };
      }
      const account = result.accountInfo;
      if (account && loginRes.response.linkedDrepId) {
        applyLinkedDrep(account, loginRes.response.linkedDrepId);
      } else if (
        providerName === AuthMethod.CARDANO_SIGNER &&
        account?.stakeKeyBech32 &&
        account.stakeKeyBech32 === loginRes.response.session?.stakeKey
      ) {
        const { findSignerDrep } = await import('./signerDrep');
        const drep = await awaitAuthOperation(
          findSignerDrep(account.stakeKeyBech32),
          params?.signal,
        );
        if (drep && !cancelled())
          account.dRepInfo = { ...account.dRepInfo, ...drep };
      }
      const session = await this.prepareWalletSession(result, providerName);
      if (cancelled()) {
        session?.stop();
        await this.discardAuthentication(providerName, attempt);
        return { success: false, outcome: { kind: 'cancelled' } };
      }
      this.activateSession(session);
      setDraftOwner(
        result.accountInfo?.stakeKeyBech32 ?? null,
        CONFIGURED_NETWORK_ID,
      );
      this.setActiveProvider(providerName);
      return {
        ...result,
        session: loginRes.response.session,
        walletApi: this.walletApi,
      };
    } catch (error) {
      await this.discardAuthentication(providerName, attempt);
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

  private async login(loginDto: UnifiedLoginDto, attempt: number) {
    try {
      const response = await this.mutateSession(async () => {
        if (attempt !== this.authenticationAttempt)
          throw new Error('Authentication cancelled');
        return userLogin(loginDto);
      });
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
    const attempt = ++this.authenticationAttempt;
    try {
      await this.sessionMutation;
      const serverSession = await getAuthSession();
      if (attempt !== this.authenticationAttempt) return { success: false };
      if (!serverSession) {
        this.releaseLocally(attempt);
        return { success: false };
      }
      const lastProvider =
        serverSession.loginMethod === 'linked_role'
          ? AuthMethod.CARDANO_SIGNER
          : serverSession.loginMethod;
      const provider = this.providers[lastProvider];
      if (!provider?.reconnect) return { success: false };
      const tokenStake = serverSession.stakeKey;
      const result = await provider.reconnect({
        silent: true,
        session: serverSession,
      });
      if (attempt !== this.authenticationAttempt) return { success: false };
      if (!result.success) {
        // Only a wallet on the wrong network ends the sign-in. A wallet that is
        // locked, slow to load or declines the silent reconnect keeps the
        // (possibly two-week) server session for the next page load.
        if (result.outcome?.kind === 'wrong_network')
          void this.disconnect().catch(() => undefined);
        else this.releaseLocally(attempt);
        if (tokenStake && result.outcome?.kind === 'wrong_network') {
          for (const listener of this.sessionListeners)
            listener({
              reason: 'wrong_network',
              stakeAddress: tokenStake,
              walletNetwork: result.outcome.walletNetwork,
              expectedNetwork: result.outcome.expectedNetwork,
            });
        }
        return result;
      }
      if (tokenStake && tokenStake !== result.accountInfo?.stakeKeyBech32) {
        await this.discardAuthentication(lastProvider, attempt);
        for (const listener of this.sessionListeners)
          listener({ reason: 'account_changed', stakeAddress: tokenStake });
        return { success: false };
      }
      const account = result.accountInfo;
      if (account && serverSession.linkedDrepId) {
        applyLinkedDrep(account, serverSession.linkedDrepId);
      } else if (
        lastProvider === AuthMethod.CARDANO_SIGNER &&
        tokenStake &&
        account
      ) {
        const { findSignerDrep } = await import('./signerDrep');
        const drep = await findSignerDrep(tokenStake);
        if (drep && attempt === this.authenticationAttempt)
          account.dRepInfo = { ...account.dRepInfo, ...drep };
      }
      const session = await this.prepareWalletSession(result, lastProvider);
      if (attempt !== this.authenticationAttempt) {
        session?.stop();
        return { success: false };
      }
      this.activateSession(session);
      setDraftOwner(
        result.accountInfo?.stakeKeyBech32 ?? null,
        CONFIGURED_NETWORK_ID,
      );
      this.setActiveProvider(lastProvider);
      return { ...result, session: serverSession, walletApi: this.walletApi };
    } catch {
      // A failed session read or wallet hiccup is not a sign-out.
      this.releaseLocally(attempt);
      return {
        success: false,
        error: 'Could not reconnect with the last provider',
      };
    }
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
    ++this.authenticationAttempt;
    const provider = this.getActiveProvider();
    this.unwatchBrowserRole();
    this.session?.stop();
    this.session = undefined;
    this.walletApi = undefined;
    this.activeProvider = null;
    setDraftOwner(null, CONFIGURED_NETWORK_ID);
    removeItemFromLocalStorage(ACTIVE_PROVIDER_LS_KEY);
    clearLegacyGovtoolStorage();
    const logout = this.mutateSession(logoutSession);
    await Promise.all([logout, provider?.disconnect()]);
  }
}

// Create a singleton instance for global use
export const authService = new AuthenticationService();
