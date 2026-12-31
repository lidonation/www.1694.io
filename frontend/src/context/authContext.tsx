'use client';
import {
  clearSession,
  startSession,
  endSession,
  sessionGeneration,
  onSessionEnded,
  type SignInIntent,
} from '@/auth/sessionState';
import { captureReturnFocus } from '@/auth/returnFocus';
import type { SessionInfo } from '../../types/auth';
import type { WalletSessionChange } from '@/auth/walletSession';
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
  useRef,
  useCallback,
} from 'react';
import { authService, AuthenticationService } from '../auth/authService';
import { AuthMethod, AccountInfo, AuthResult } from '../../types/auth';
import { CardanoApiWallet } from '@/models/wallet';
import { onWipe, wipeSavedData } from '@/lib/offline/wipe';

interface AuthContextType {
  returnFocus: () => HTMLElement | null;
  sessionEnded: boolean;
  dismissSessionEnded: () => void;
  signInRequested: boolean;
  restoreLinkedSession: () => Promise<void>;
  requestSignIn: (intent?: SignInIntent) => void;
  cancelSignIn: () => void;
  pendingIntent: SignInIntent | null;
  takeIntent: (kind: SignInIntent['kind']) => SignInIntent | null;
  isAuthenticated: boolean;
  accountInfo: AccountInfo | null;
  walletApi?: CardanoApiWallet;
  isAuthenticating: boolean;
  authError: string | null;
  walletBeingConnected?: string | null;
  activeProvider: AuthMethod | null;
  authenticate: (
    method: AuthMethod | string,
    params?: any,
  ) => Promise<AuthResult>;
  logout: () => Promise<void>;
  sessionChange: WalletSessionChange | null;
  dismissSessionChange: () => void;
  /** The site sign-in the server holds; its expiry says whether it was remembered. */
  serverSession: SessionInfo | null;
}

const AuthContext = createContext<AuthContextType>({
  returnFocus: () => null,
  sessionEnded: false,
  dismissSessionEnded: () => {},
  signInRequested: false,
  restoreLinkedSession: async () => {},
  requestSignIn: () => {},
  cancelSignIn: () => {},
  pendingIntent: null,
  takeIntent: () => null,
  isAuthenticated: false,
  accountInfo: null,
  walletApi: undefined,
  walletBeingConnected: null,
  isAuthenticating: false,
  authError: null,
  activeProvider: null,
  authenticate: async () => ({
    success: false,
    error: 'No authentication method provided',
  }),
  logout: async () => {},
  sessionChange: null,
  dismissSessionChange: () => {},
  serverSession: null,
});

interface AuthProviderProps {
  children: ReactNode;
  service?: AuthenticationService;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({
  children,
  service = authService,
}) => {
  const [sessionEnded, setSessionEnded] = useState(false);
  const [serverSession, setServerSession] = useState<SessionInfo | null>(null);
  const [signInRequested, setSignInRequested] = useState(false);
  const [pendingIntent, setPendingIntent] = useState<SignInIntent | null>(null);
  const intentRef = useRef<SignInIntent | null>(null);
  const originPath = useRef('');
  const focusOrigin = useRef<() => HTMLElement | null>(() => null);
  const returnFocus = useCallback(() => focusOrigin.current(), []);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const requestSignIn = useCallback(
    (intent?: SignInIntent) => {
      if (!sessionEnded) focusOrigin.current = captureReturnFocus();
      originPath.current = window.location.pathname;
      intentRef.current = intent ?? null;
      setPendingIntent(intent ?? null);
      setSessionEnded(false);
      setSignInRequested(true);
    },
    [sessionEnded],
  );
  const cancelSignIn = useCallback(() => {
    intentRef.current = null;
    setPendingIntent(null);
    setSignInRequested(false);
  }, []);
  const [sessionChange, setSessionChange] =
    useState<WalletSessionChange | null>(null);
  const hasReconnected = useRef(false);
  const authenticationAttempt = useRef(0);
  const [walletBeingConnected, setWalletBeingConnected] = useState<
    string | null
  >(null);
  const takeIntent = useCallback(
    (kind: SignInIntent['kind']) => {
      const intent = intentRef.current;
      if (!isAuthenticated || intent?.kind !== kind) return null;
      intentRef.current = null;
      setPendingIntent(null);
      return window.location.pathname === originPath.current ? intent : null;
    },
    [isAuthenticated],
  );
  const [accountInfo, setAccountInfo] = useState<AccountInfo | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeProvider, setActiveProvider] = useState<AuthMethod | null>(null);
  const [walletApi, setWalletApi] = useState<CardanoApiWallet | undefined>(
    undefined,
  );

  useEffect(
    () =>
      onSessionEnded(() => {
        focusOrigin.current = captureReturnFocus();
        ++authenticationAttempt.current;
        setIsAuthenticated(false);
        setAccountInfo(null);
        setWalletApi(undefined);
        setActiveProvider(null);
        setIsAuthenticating(false);
        setServerSession(null);
        setSessionEnded(true);
        setSessionChange(null);
        cancelSignIn();
        void service.disconnect().catch(() => undefined);
      }),
    [service, cancelSignIn],
  );

  useEffect(() => {
    if (!serverSession) return;
    const generation = sessionGeneration();
    const deadline = Date.parse(serverSession.expiresAt);
    let timeout: ReturnType<typeof setTimeout>;
    const expire = () => {
      clearTimeout(timeout);
      const remaining = deadline - Date.now();
      if (!Number.isFinite(remaining) || remaining <= 0) endSession(generation);
      else timeout = setTimeout(expire, Math.min(2147483647, remaining));
    };
    expire();
    window.addEventListener('focus', expire);
    document.addEventListener('visibilitychange', expire);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener('focus', expire);
      document.removeEventListener('visibilitychange', expire);
    };
  }, [serverSession]);

  // Signing out or changing account in one tab ends the sign-in in all (#897).
  useEffect(
    () =>
      onWipe((elsewhere) => {
        if (!elsewhere) return;
        ++authenticationAttempt.current;
        clearSession();
        setServerSession(null);
        cancelSignIn();
        setIsAuthenticated(false);
        setAccountInfo(null);
        setWalletApi(undefined);
        setActiveProvider(null);
        setIsAuthenticating(false);
        service.endLocally?.();
      }),
    [service, cancelSignIn],
  );

  // A sign-out made without a connection reaches the server on reconnect.
  useEffect(() => {
    const finish = () => void service.finishSignOut?.();
    window.addEventListener('online', finish);
    return () => window.removeEventListener('online', finish);
  }, [service]);

  useEffect(
    () =>
      service.onWalletSessionChange?.((change) => {
        void wipeSavedData();
        ++authenticationAttempt.current;
        clearSession();
        setServerSession(null);
        cancelSignIn();
        setIsAuthenticated(false);
        setAccountInfo(null);
        setWalletApi(undefined);
        setActiveProvider(null);
        setIsAuthenticating(false);
        setSessionChange(change);
      }),
    [service, cancelSignIn],
  );

  useEffect(() => {
    const checkAuthStatus = async () => {
      if (service.isConnected()) {
        setIsAuthenticated(true);
        setActiveProvider(service.getActiveProviderName());
        const attempt = authenticationAttempt.current;
        const info = await service.getAccountInfo();
        if (attempt === authenticationAttempt.current) setAccountInfo(info);
      }
    };

    checkAuthStatus();
  }, [service]);

  const restoreLinkedSession = useCallback(async () => {
    const attempt = authenticationAttempt.current;
    try {
      const result = await service.reconnect();
      if (result.success && attempt === authenticationAttempt.current) {
        if (result.session) startSession(result.session);
        setServerSession(result.session ?? null);
        setIsAuthenticated(true);
        setActiveProvider(service.getActiveProviderName());
        setAccountInfo(result.accountInfo || null);
        setWalletApi(result.walletApi);
        hasReconnected.current = true;
      }
    } catch (error) {
      console.error('Reconnection error:', error);
    }
  }, [service]);

  useEffect(() => {
    if (!hasReconnected.current) void restoreLinkedSession();
  }, [restoreLinkedSession]);

  /**
   * Authenticate with a specific method
   * @param method Authentication method to use
   * @param params Optional parameters for the method
   * @returns Success status
   */
  const authenticate = async (
    method: AuthMethod | string,
    params?: any,
  ): Promise<AuthResult> => {
    const attempt = ++authenticationAttempt.current;
    setIsAuthenticating(true);
    setAuthError(null);

    try {
      if (method === AuthMethod.HOT_WALLET) {
        setWalletBeingConnected(
          typeof params === 'string' ? params : params?.walletName,
        );
      }
      const result = await service.authenticate(method, params);
      if (attempt !== authenticationAttempt.current)
        return { success: false, outcome: { kind: 'cancelled' } };

      if (result.success) {
        setSessionChange(null);
        setSessionEnded(false);
        setSignInRequested(false);
        if (result.session) startSession(result.session);
        setServerSession(result.session ?? null);
        setIsAuthenticated(true);
        setAccountInfo(result.accountInfo || null);
        setActiveProvider(service.getActiveProviderName());
        if (result.walletApi) {
          setWalletApi(result.walletApi);
        }
        setWalletBeingConnected(null);
        return result;
      } else {
        clearSession();
        setServerSession(null);
        setAuthError(result.error || 'Authentication failed');
        setIsAuthenticated(false);
        setAccountInfo(null);
        setActiveProvider(null);
        setWalletApi(undefined);
        setWalletBeingConnected(null);
        return result;
      }
    } catch (error) {
      if (attempt !== authenticationAttempt.current)
        return { success: false, outcome: { kind: 'cancelled' } };
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      clearSession();
      setServerSession(null);
      setAuthError(errorMessage);
      setIsAuthenticated(false);
      setAccountInfo(null);
      setActiveProvider(null);
      setWalletApi(undefined);
      setWalletBeingConnected(null);
      return {
        success: false,
        error: errorMessage,
      };
    } finally {
      if (attempt === authenticationAttempt.current) setIsAuthenticating(false);
    }
  };

  const logout = async (): Promise<void> => {
    void wipeSavedData();
    clearSession();
    setServerSession(null);
    cancelSignIn();
    ++authenticationAttempt.current;
    setIsAuthenticated(false);
    setAccountInfo(null);
    setWalletApi(undefined);
    setActiveProvider(null);
    setIsAuthenticating(false);
    await service.disconnect();
  };

  const value = {
    returnFocus,
    sessionEnded,
    dismissSessionEnded: () => setSessionEnded(false),
    signInRequested,
    restoreLinkedSession,
    requestSignIn,
    cancelSignIn,
    pendingIntent,
    takeIntent,
    isAuthenticated,
    accountInfo,
    isAuthenticating,
    authError,
    activeProvider,
    authenticate,
    logout,
    walletApi,
    walletBeingConnected,
    sessionChange,
    dismissSessionChange: () => setSessionChange(null),
    serverSession,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

/**
 * Hook to use the authentication context
 * @returns Authentication context
 */
export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  return context;
};
