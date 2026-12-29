'use client';

import { useTranslations } from 'next-intl';
import type { GovernanceSession } from '@/auth/governanceSession';
import { openWalletMenu } from '@/components/roles/roleMenu';
import { Button } from '@/components/ui/Button';
import { SignalAudience } from './SignalAudience';

/** The active role, with one button to the wallet menu's role picker: roles are signed in there, never on the page. */
export function RoleBar({ session }: { session: GovernanceSession }) {
  const t = useTranslations('votingCenter.roleAccess');
  return (
    <div className="base_container py-space-3 gap-space-3 flex flex-wrap items-center justify-between">
      <p className="type-label min-w-0 wrap-anywhere">
        {t('active', { role: t(session.role), credential: session.credential })}
      </p>
      <Button
        variant="secondary"
        data-testid="change-role"
        onClick={() => openWalletMenu('roles')}
      >
        {t('change')}
      </Button>
    </div>
  );
}

/** No role yet: the page points at the wallet menu, where every role signs in. */
export function ChooseRole({
  session,
}: {
  session?: GovernanceSession | null;
}) {
  const page = useTranslations('governanceSignIn');
  const t = useTranslations('votingCenter.roleAccess');
  return (
    <div className="base_container py-space-6 gap-space-4 grid max-w-[40rem]">
      <h1 className="type-title-xl">{page('title')}</h1>
      {session ? (
        <SignalAudience session={session} />
      ) : (
        <>
          <p>{t('chooseBody')}</p>
          <div>
            <Button
              data-testid="choose-role"
              onClick={() => openWalletMenu('roles')}
            >
              {t('menu')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
