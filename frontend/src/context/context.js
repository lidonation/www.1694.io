'use client';
import QueryProvider from './queryClientProvider';
import { GlobalNotificationsProvider } from './globalNotificationContext';
import { GlobalProvider } from './globalContext';
import { AuthProvider } from './authContext';
import { AccountMenuProvider } from './accountMenuContext';
import { DRepClaimAfterLogin } from '@/components/ownership/DRepClaimAfterLogin';
import { useEffect, useRef } from 'react';
import { initializeAuthentication } from '../auth/initAuth';
import { clearLegacyDrepTabKeys } from '../lib/localStorage';

function AuthInitializer({ children }) {
  const isInitialized = useRef(false);

  useEffect(() => {
    if (!isInitialized.current) {
      initializeAuthentication();
      isInitialized.current = true;
    }
  }, []);

  return <>{children}</>;
}

export function AppContextProvider({ children }) {
  useEffect(clearLegacyDrepTabKeys, []);
  return (
    <QueryProvider>
      <GlobalNotificationsProvider>
        <AuthProvider>
          <AuthInitializer>
            <GlobalProvider>
              <AccountMenuProvider>
                {children}
                <DRepClaimAfterLogin />
              </AccountMenuProvider>
            </GlobalProvider>
          </AuthInitializer>
        </AuthProvider>
      </GlobalNotificationsProvider>
    </QueryProvider>
  );
}
