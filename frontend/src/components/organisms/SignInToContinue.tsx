'use client';
import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/context/authContext';
import { Button } from '../ui/Button';

export function SignInToContinue() {
  const { isAuthenticated, requestSignIn, pendingIntent, takeIntent } =
    useAuth();
  const t = useTranslations('sessionEnded');
  useEffect(() => {
    if (isAuthenticated && pendingIntent?.kind === 'write-note')
      takeIntent('write-note');
  }, [isAuthenticated, pendingIntent, takeIntent]);
  if (isAuthenticated) return null;
  return (
    <Button onClick={() => requestSignIn({ kind: 'write-note' })}>
      {t('signInFirst')}
    </Button>
  );
}
