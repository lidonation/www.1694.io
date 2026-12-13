'use client';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/authContext';
import { useAccountMenu } from '@/context/accountMenuContext';
import { useWallet } from '@/context/globalContext';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { profileLookupId } from '@/lib/profileRoute';
import { StatePanel } from '@/components/ui/StatePanel';
import { NoteComposer } from '@/components/dreps/notes/NoteComposer';

export default function NewNoteForm() {
  return <NoteEditorAccess />;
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
  const { profileId, profiles } = useAccountMenu();
  const requested = useSearchParams().get('drep');
  const targetId =
    requested ||
    profileId ||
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
        title={t('heading')}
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
          {
            children: t('claim'),
            onClick: () => requestSignIn({ kind: 'claim', drepId: targetId }),
          },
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
  const canonical = profileLookupId(targetId);
  const siteProfileId = canonical
    ? Number(
        profiles.find(
          (profile) => profileLookupId(profile.claimedDRepBech32) === canonical,
        )?.claimedDRepId,
      )
    : NaN;
  return (
    <NoteComposer
      key={`${targetId}:${accountInfo?.stakeKeyBech32 || ''}`}
      targetId={targetId}
      siteProfileId={
        Number.isInteger(siteProfileId) && siteProfileId > 0
          ? siteProfileId
          : undefined
      }
    />
  );
}
