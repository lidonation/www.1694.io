'use client';

import { useTranslations } from 'next-intl';
import { openWalletMenu } from '@/components/roles/roleMenu';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Link } from '@/components/ui/Link';
import { StatePanel } from '@/components/ui/StatePanel';

/** Spec 20 `Voting Center: not a DRep`, at the DRep-only addresses; a delegator is sent to the Voting Center. */
export function NotADrep({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations('votingCenter');
  const registration = useTranslations('drepRegistration');
  return (
    <div className="base_container py-space-6 gap-space-5 flex min-w-0 flex-col">
      <Breadcrumbs
        items={[
          { label: t('home'), href: '/', hideOnPhone: true },
          { label: t('title'), href: '/voting-center' },
        ]}
      />
      <div className="gap-space-4 flex max-w-[40rem] flex-col">
        <StatePanel
          headingLevel={1}
          variant="page"
          title={t(
            signedIn ? 'refused.delegatorTitle' : 'refused.signedOutTitle',
          )}
          actions={[
            {
              onClick: () => openWalletMenu('roles'),
              children: t('refused.signIn'),
            },
            {
              href: '/dreps/register',
              children: registration('title'),
              variant: 'secondary',
            },
          ]}
        >
          {t(signedIn ? 'refused.delegatorBody' : 'refused.signedOutBody')}
        </StatePanel>
        {signedIn ? (
          <Link href="/voting-center" arrow>
            {t('refused.delegatorLink')}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
