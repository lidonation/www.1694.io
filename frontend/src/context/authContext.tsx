'use client';
import type { WalletSessionChange } from '@/auth/walletSession';
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
  useRef,
} from 'react';
import { authService, AuthenticationService } from '../auth/authService';
import { AuthMethod, AccountInfo, AuthResult } from '../../types/auth';
import { CardanoApiWallet } from '@/models/wallet';
import { postAutoClaimProfile } from '@/services/requests/postAutoClaimProfile';

interface AuthContextType {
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
}

const AuthContext = createContext<AuthContextType>({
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
});

interface AuthProviderProps {
  children: ReactNode;
  service?: AuthenticationService;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({
  children,
  service = authService,
}) => {
  const [sessionChange, setSessionChange] =
    useState<WalletSessionChange | null>(null);
  const hasReconnected = useRef(false);
  const authenticationAttempt = useRef(0);
  const [walletBeingConnected, setWalletBeingConnected] = useState<
    string | null
  >(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [accountInfo, setAccountInfo] = useState<AccountInfo | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeProvider, setActiveProvider] = useState<AuthMethod | null>(null);
  const [walletApi, setWalletApi] = useState<CardanoApiWallet | undefined>(
    undefined,
  );

  useEffect(
    () =>
      service.onWalletSessionChange?.((change) => {
        ++authenticationAttempt.current;
        setIsAuthenticated(false);
        setAccountInfo(null);
        setWalletApi(undefined);
        setActiveProvider(null);
        setIsAuthenticating(false);
        setSessionChange(change);
      }),
    [service],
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

  useEffect(() => {
    const tryReconnect = async () => {
      if (hasReconnected.current) return;
      const attempt = authenticationAttempt.current;
      try {
        const result = await service.reconnect();
        if (result.success && attempt === authenticationAttempt.current) {
          setIsAuthenticated(true);
          setActiveProvider(service.getActiveProviderName());
          setAccountInfo(result.accountInfo || null);
          hasReconnected.current = true;
          if (result.walletApi) {
            setWalletApi(result.walletApi);
          }
        }
      } catch (error) {
        console.error('Reconnection error:', error);
      }
    };

    tryReconnect();
  }, [service]);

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
        setIsAuthenticated(true);
        setAccountInfo(result.accountInfo || null);
        setActiveProvider(service.getActiveProviderName());
        if (result.walletApi) {
          setWalletApi(result.walletApi);
        }
        setWalletBeingConnected(null);
        //atempt to auto-claim profile if applicable
        return result;
      } else {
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

  const autoClaimProfile = async (
    stakeKey: string,
    signature: string,
    signatureKey: string,
  ) => {
    try {
      const result = await postAutoClaimProfile({
        stakeKey,
        signature,
        signatureKey,
      });
      if (result.success) {
        return { success: true };
      } else {
        return { success: false, error: result.error || 'Auto claim failed' };
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      return { success: false, error: errorMessage };
    }
  };

  const logout = async (): Promise<void> => {
    ++authenticationAttempt.current;
    setIsAuthenticated(false);
    setAccountInfo(null);
    setWalletApi(undefined);
    setActiveProvider(null);
    setIsAuthenticating(false);
    await service.disconnect();
  };

  const value = {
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
