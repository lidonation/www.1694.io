'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Button } from '@/components/ui/Button';
import { Table } from '@/components/ui/Table';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Menu } from '@/components/ui/Menu';
import { cx, focusRing } from '@/components/ui/classes';
import {
  accountDestinations as account,
  headerDestinations as routes,
} from '@/components/layout/header.types';
import { mobileElsewhere } from '@/components/layout/mobile-menu.types';
import { useWallet } from '@/context/globalContext';
import { useGetOwnership } from '@/hooks/useGetOwnership';
import { useGetAdaHolderCurrentDelegationQuery } from '@/hooks/useGetAdaHolderCurrentDelegationQuery';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';

const actionKeys = ['1', '2', '3', '4', '5', '6', '7'] as const;
const stepKeys = ['1', '2', '3'] as const;
const headingClass = 'type-title-lg text-text-primary mb-space-3';
const sectionClass = cx('scroll-mt-24', focusRing);

export default function Page() {
  const t = useTranslations('learn.aboutDreps');
  const { wallet, user } = useWallet();
  const connected = wallet.isConnected;
  const profileId =
    user.dRepProfilesClaimed?.[0]?.claimedDRepBech32 || wallet.dRepIdBech32;
  const { ownership, isOwnershipLoading, isError } = useGetOwnership({
    drepId: connected ? profileId || '' : '',
    voterId: connected
      ? wallet.dRepIdBech32 || wallet.stakeKeyBech32 || ''
      : '',
  });
  const owner =
    connected && ownership?.result === true && !isOwnershipLoading && !isError;
  const {
    currentDelegation,
    isCurrentDelegationLoading,
    isCurrentDelegationError,
  } = useGetAdaHolderCurrentDelegationQuery(
    connected ? wallet.stakeKey || undefined : undefined,
  );
  const delegateId =
    connected && !isCurrentDelegationLoading && !isCurrentDelegationError
      ? currentDelegation?.drep_view
      : undefined;
  const special =
    delegateId === 'drep_always_abstain' ||
    delegateId === 'drep_always_no_confidence';
  let lookupId = special ? undefined : delegateId || undefined;
  if (owner) lookupId = profileId || undefined;
  const { dRep } = useGetSingleDRepQuery(lookupId);
  let chooseTitle = t('chooseTitle');
  if (connected) chooseTitle = t('delegationTitle');
  if (owner) chooseTitle = t('profileTitle');
  const [activeId, setActiveId] = useState('what-is-a-drep');
  const sections = [
    { value: 'what-is-a-drep', label: t('whatTitle') },
    { value: 'what-dreps-vote-on', label: t('votesTitle') },
    { value: 'how-delegation-works', label: t('howTitle') },
    {
      value: 'choose-a-drep',
      label: chooseTitle,
    },
    ...(!owner ? [{ value: 'become-a-drep', label: t('becomeTitle') }] : []),
  ];
  useEffect(() => {
    const ids = [
      'what-is-a-drep',
      'what-dreps-vote-on',
      'how-delegation-works',
      'choose-a-drep',
      ...(!owner ? ['become-a-drep'] : []),
    ];
    const update = () => {
      let current = ids[0];
      for (const id of ids) {
        const section = document.getElementById(id);
        if (
          section &&
          section.getBoundingClientRect().top <= window.innerHeight / 3
        )
          current = id;
      }
      setActiveId(current);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [owner]);

  let delegationName = dRep?.drep_name || delegateId || '';
  if (special)
    delegationName = t(
      delegateId === 'drep_always_abstain' ? 'abstain' : 'noConfidence',
    );
  let delegationMessage = t('noDelegation');
  if (delegateId)
    delegationMessage = t('delegationBody', { name: delegationName });
  if (isCurrentDelegationError) delegationMessage = t('unavailable');
  if (isCurrentDelegationLoading) delegationMessage = t('loading');
  let profileStatus = t('profileTitle');
  if (dRep?.active) profileStatus = t('profileActive');
  if (dRep?.retired) profileStatus = t('profileRetired');
  const rows = actionKeys.map((key) => ({
    key,
    label: t(`actions.${key}.label`),
    description: t(`actions.${key}.description`),
  }));

  return (
    <div className="py-space-6">
      <Breadcrumbs
        label={t('breadcrumb')}
        items={[
          { label: t('home'), href: routes.home },
          { label: t('learn') },
          { label: t('title') },
        ]}
      />
      <div className="mt-space-5 lg:gap-space-7 relative lg:grid lg:grid-cols-[256px_minmax(0,720px)] min-[96rem]:grid-cols-[minmax(256px,1fr)_720px_minmax(256px,1fr)]">
        <nav
          aria-label={t('contents')}
          className="mb-space-6 lg:sticky lg:top-24 lg:mb-0 lg:self-start min-[96rem]:w-64"
        >
          <div className="lg:hidden">
            <Menu
              trigger={t('contents')}
              align="start"
              items={sections.map((section) => ({
                ...section,
                href: `#${section.value}`,
              }))}
              onSelect={(id) => {
                setActiveId(id);
                // Let the menu restore focus before moving it to the chosen section.
                window.setTimeout(
                  () =>
                    document.getElementById(id)?.focus({ preventScroll: true }),
                  0,
                );
              }}
            />
          </div>
          <div className="hidden lg:block">
            <p className="type-label text-text-primary mb-space-3">
              {t('contents')}
            </p>
            <ul className="gap-space-1 flex flex-col">
              {sections.map((section) => (
                <li key={section.value}>
                  <a
                    href={`#${section.value}`}
                    aria-current={
                      activeId === section.value ? 'location' : undefined
                    }
                    className={cx(
                      'type-body-small px-space-4 py-space-2 ui-hover:text-action-primary block border-s-2 wrap-anywhere',
                      activeId === section.value
                        ? 'border-action-primary text-action-primary'
                        : 'text-text-secondary border-transparent',
                      focusRing,
                    )}
                    onClick={() => setActiveId(section.value)}
                  >
                    {section.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>
        <article
          aria-labelledby="about-dreps-title"
          className="text-text-primary max-w-[720px] min-w-0 min-[96rem]:col-start-2"
        >
          <h1 id="about-dreps-title" className="type-title-xl">
            {t('title')}
          </h1>
          <p className="type-body-large text-text-secondary mt-space-3">
            {t('lead')}
          </p>
          <div className="type-body mt-space-8 gap-space-8 flex flex-col wrap-anywhere">
            <section id="what-is-a-drep" tabIndex={-1} className={sectionClass}>
              <h2 className={headingClass}>{t('whatTitle')}</h2>
              <p>{t('whatBody')}</p>
            </section>
            <section
              id="what-dreps-vote-on"
              tabIndex={-1}
              className={sectionClass}
            >
              <h2 className={headingClass}>{t('votesTitle')}</h2>
              <p className="mb-space-6">{t('votesBody')}</p>
              <Table
                caption={t('votesTitle')}
                rows={rows}
                getRowKey={(row) => row.key}
                columns={[
                  {
                    key: 'type',
                    header: t('type'),
                    cell: (row) => row.label,
                    width: '32%',
                  },
                  {
                    key: 'effect',
                    header: t('effect'),
                    cell: (row) => row.description,
                  },
                ]}
              />
              <p className="type-body-small text-text-secondary mt-space-4">
                {t('ratification')}
              </p>
            </section>
            <section
              id="how-delegation-works"
              tabIndex={-1}
              className={sectionClass}
            >
              <h2 className={headingClass}>{t('howTitle')}</h2>
              <ol
                aria-label={t('howTitle')}
                className="mb-space-8 gap-space-4 flex list-none flex-col"
              >
                {stepKeys.map((key) => (
                  <li key={key} className="gap-space-4 flex">
                    <span
                      aria-hidden="true"
                      className="type-body-large text-action-primary w-4 shrink-0"
                    >
                      {key}
                    </span>
                    <span>{t(`steps.${key}`)}</span>
                  </li>
                ))}
              </ol>
              <Alert kind="info" title={t('alertTitle')}>
                {t('alertBody')}
              </Alert>
            </section>
            <section id="choose-a-drep" tabIndex={-1} className={sectionClass}>
              <h2 className={headingClass}>{sections[3].label}</h2>
              {owner ? (
                <>
                  <Badge
                    kind={
                      dRep?.active && !dRep?.retired ? 'success' : 'neutral'
                    }
                  >
                    {profileStatus}
                  </Badge>
                  <p className="mt-space-4">{t('profileBody')}</p>
                  <div className="mt-space-6 gap-space-3 flex flex-wrap">
                    <Button href={account.edit}>{t('edit')}</Button>
                    <Button variant="secondary" href={account.note}>
                      {t('write')}
                    </Button>
                  </div>
                </>
              ) : null}
              {!owner && connected ? (
                <>
                  {delegateId ? (
                    <Badge kind="success">{t('delegating')}</Badge>
                  ) : null}
                  <p className="mt-space-4">{delegationMessage}</p>
                  <div className="mt-space-6 gap-space-3 flex flex-wrap">
                    {delegateId && !special ? (
                      <Button href={`${account.profile(delegateId)}/timeline`}>
                        {t('timeline')}
                      </Button>
                    ) : null}
                    <Button
                      variant={delegateId && !special ? 'secondary' : 'primary'}
                      href={routes.dreps}
                    >
                      {t('change')}
                    </Button>
                  </div>
                </>
              ) : null}
              {!owner && !connected ? (
                <>
                  <p>{t('chooseBody')}</p>
                  <div className="mt-space-6">
                    <Button href={routes.dreps}>{t('browse')}</Button>
                  </div>
                </>
              ) : null}
            </section>
            {!owner ? (
              <section
                id="become-a-drep"
                tabIndex={-1}
                className={sectionClass}
              >
                <h2 className={headingClass}>{t('becomeTitle')}</h2>
                <p>{t('becomeBody')}</p>
                <div className="mt-space-6">
                  <Button href={mobileElsewhere.govToolMainnet} external>
                    {t('register')}
                  </Button>
                </div>
                <p className="type-caption text-text-secondary mt-space-3">
                  {t('govtoolDisclosure')}
                </p>
              </section>
            ) : null}
          </div>
        </article>
      </div>
    </div>
  );
}
