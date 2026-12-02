'use client';
import {
  NextIntlClientProvider,
  useMessages,
  useLocale,
  useTranslations,
} from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { accountDestinations } from '@/components/layout/header.types';
import { useAuth } from '@/context/authContext';
import { useWallet } from '@/context/globalContext';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { StatePanel } from '@/components/ui/StatePanel';
import { NoteComposer } from '@/components/dreps/notes/NoteComposer';
import messages from '../../../messages/note-composer.en.json';

export default function NewNoteForm() {
  const shared = useMessages();
  const locale = useLocale();
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ ...shared, noteComposer: messages }}
    >
      <NoteEditorAccess />
    </NextIntlClientProvider>
  );
}
function NoteEditorAccess() {
  const t = useTranslations('noteComposer');
  const {
    isAuthenticated,
    isAuthenticating,
    accountInfo,
    requestSignIn,
    logout,
  } = useAuth();
  const { wallet } = useWallet();
  const requested = useSearchParams().get('drep');
  const targetId =
    requested ||
    accountInfo?.dRepInfo?.dRepIdBech32 ||
    wallet.dRepIdBech32 ||
    '';
  const ownership = useProfileOwnership(isAuthenticated ? targetId : '');
  if (isAuthenticating || (isAuthenticated && ownership.state === 'checking'))
    return <p role="status">{t('checking')}</p>;
  if (!isAuthenticated)
    return (
      <StatePanel
        headingLevel={2}
        title={t('signIn')}
        actions={[
          {
            children: t('signIn'),
            onClick: () => requestSignIn({ kind: 'write-note' }),
          },
        ]}
      >
        {t('signedOut')}
      </StatePanel>
    );
  if (targetId && ownership.state === 'unavailable')
    return (
      <StatePanel
        headingLevel={2}
        title={t('unavailable')}
        actions={[
          { children: t('retry'), onClick: () => void ownership.retry() },
        ]}
      >
        {t('unavailable')}
      </StatePanel>
    );
  if (ownership.state !== 'owner-claimed')
    return (
      <StatePanel
        headingLevel={2}
        title={t('heading')}
        actions={[
          { children: t('claim'), href: accountDestinations.claim(targetId) },
          {
            children: t('switch'),
            variant: 'secondary',
            onClick: () =>
              void logout().then(() => requestSignIn({ kind: 'write-note' })),
          },
        ]}
      >
        {requested && ownership.state === 'not-owner'
          ? t('notOwner')
          : t('noProfile', {
              address:
                accountInfo?.addressBech32 || accountInfo?.stakeKeyBech32 || '',
            })}
      </StatePanel>
    );
  return (
    <NoteComposer
      key={`${targetId}:${accountInfo?.stakeKeyBech32 || ''}`}
      targetId={targetId}
    />
  );
}
