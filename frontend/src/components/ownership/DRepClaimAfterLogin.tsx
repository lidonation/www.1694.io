'use client';

import { useEffect, useEffectEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { governanceSessionKey } from '@/components/votingCenter/useVotingCenter';
import { useAuth } from '@/context/authContext';
import { useModals } from '@/context/globalContext';
import { useCompleteDrepClaim } from '@/hooks/useSessionDrepClaim';

export function DRepClaimAfterLogin() {
  const {
    isAuthenticated,
    isAuthenticating,
    signInRequested,
    pendingIntent,
    takeIntent,
    serverSession,
  } = useAuth();
  const client = useQueryClient();
  useEffect(() => {
    if (!serverSession) return;
    void client.invalidateQueries({ queryKey: governanceSessionKey });
    void client.invalidateQueries({
      queryKey: ['voting-center', 'menu-roles'],
    });
  }, [client, serverSession]);
  const { loginModal } = useModals();
  const linking = pendingIntent?.kind === 'link-drep';
  const { mutate: complete } = useCompleteDrepClaim();
  const finish = useEffectEvent(() => {
    const intent = takeIntent('link-drep');
    if (intent?.kind === 'link-drep') complete(intent.drepId);
  });
  useEffect(() => {
    if (
      !linking ||
      !isAuthenticated ||
      isAuthenticating ||
      signInRequested ||
      loginModal.isOpen
    )
      return;
    finish();
  }, [
    linking,
    isAuthenticated,
    isAuthenticating,
    signInRequested,
    loginModal.isOpen,
  ]);
  return null;
}
