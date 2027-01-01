'use client';
import { PlaceholderPanel } from '@/components/ui/ShapedLoader';
import {
  createContext,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslations } from 'next-intl';
import {
  isUnknownVoter,
  useVoterDataByIdentityQuery,
} from '@/hooks/useGetVoterDataByIdentityQuery';
import { useAuth } from '@/context/authContext';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { BreadcrumbNoticeFrame } from '@/components/ui/BreadcrumbRow';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { InfoBubble } from '@/components/ui/InfoBubble';
import {
  ADAHandleChip,
  parseDisplayHandle,
} from '@/components/ui/ADAHandleChip';
import { DateValue } from '@/components/formatting/Values';
import { useVisibleAdaHandle } from '@/hooks/useVisibleAdaHandle';
import { StatePanel } from '@/components/ui/StatePanel';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import VoterDashboardTabs from './VoterDashboardTabs';
import VoterWalletStats from './VoterWalletStats';
import { VoterOpenedByHandle } from './VoterOpenedByHandle';
import { normalizeStakeAddress, shortenVoterId } from './voterPresentation';
import type { VoterData } from '../../../types/api';

type VoterOverview = {
  address: string;
  voterData: VoterData;
  retry: () => void;
  fetching: boolean;
};
const VoterContext = createContext<VoterOverview | null>(null);
export function useVoterOverview() {
  const value = useContext(VoterContext);
  if (!value) throw new Error('Voter overview requires VoterFrame');
  return value;
}

export function VoterFrame({
  voterId,
  children,
}: {
  voterId: string;
  children: ReactNode;
}) {
  const address = normalizeStakeAddress(voterId);
  const t = useTranslations('voter');
  const query = useVoterDataByIdentityQuery(address ?? '');
  const { accountInfo, isAuthenticated } = useAuth();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>(
    'idle',
  );
  const title = address ?? voterId;
  const retry = () => {
    void query.refetch();
  };
  const notFound =
    !address ||
    isUnknownVoter(query.fetchError) ||
    (!query.isVoterDataLoading &&
      !query.fetchError &&
      query.voterData === null);
  const head = useRef<HTMLElement>(null);
  const { ref: identity, result: checked } = useVisibleAdaHandle(
    notFound ? null : address,
  );
  const handle = parseDisplayHandle(checked?.handle);
  const ownPage =
    address && isAuthenticated && accountInfo?.stakeKeyBech32 === address;
  let content;
  if (notFound)
    content = (
      <StatePanel title={t('notFound')} headingLevel={2}>
        {t('notFoundBody')}
      </StatePanel>
    );
  else if (query.fetchError && !query.voterData)
    content = (
      <StatePanel
        title={t('couldNotLoad')}
        headingLevel={2}
        actions={[
          { children: t('retry'), onClick: retry, pending: query.isFetching },
        ]}
      >
        {t('loadFailedBody')}
      </StatePanel>
    );
  else if (query.isVoterDataLoading || !query.voterData)
    content = (
      <LoadingPlaceholder label={t('loading')}>
        <div className="gap-space-3 grid sm:grid-cols-3">
          <PlaceholderPanel />
          <PlaceholderPanel />
          <PlaceholderPanel />
        </div>
        <div className="gap-space-3 flex">
          <Skeleton className="rounded-pill h-10 w-28" />
          <Skeleton className="rounded-pill h-10 w-28" />
        </div>
        <PlaceholderPanel className="min-h-48" />
      </LoadingPlaceholder>
    );
  else
    content = (
      <VoterContext.Provider
        value={{
          address,
          voterData: query.voterData,
          retry,
          fetching: query.isFetching,
        }}
      >
        <VoterWalletStats voterData={query.voterData} />
        <VoterDashboardTabs voterId={voterId} />
        <div data-content-reveal className="min-w-0">
          {children}
        </div>
      </VoterContext.Provider>
    );
  return (
    <BreadcrumbNoticeFrame
      className="text-text-primary gap-space-6 py-space-5 flex min-w-0 flex-col"
      trail={
        <Breadcrumbs
          items={[
            { label: t('home'), href: '/' },
            { label: t('voter') },
            { label: shortenVoterId(title) },
          ]}
        />
      }
    >
      <header ref={head} className="gap-space-3 flex min-w-0 flex-col">
        {address && !notFound && <VoterOpenedByHandle address={address} />}
        <div
          ref={identity}
          className="gap-space-2 flex min-h-[26px] min-w-0 items-center"
        >
          <p className="type-body-small text-text-secondary shrink-0">
            {t('voter')}
          </p>
          {handle && checked && (
            <>
              <ADAHandleChip handle={handle} size="label" />
              <InfoBubble
                label={t('aboutHandles')}
                title={t('handlesTitle')}
                cardRef={head}
              >
                <span className="gap-space-3 flex flex-col">
                  <span>{t('handlesHolds')}</span>
                  <span>{t('handlesBeside')}</span>
                  <span>
                    {t('handlesFullAddress')}
                    <span
                      dir="ltr"
                      translate="no"
                      className="type-mono-small text-text-primary block wrap-anywhere select-all"
                    >
                      {address}
                    </span>
                  </span>
                  <span>
                    {t.rich('handlesChecked', {
                      date: () => (
                        <DateValue value={checked.checkedAt} hideEpoch />
                      ),
                    })}
                  </span>
                </span>
              </InfoBubble>
            </>
          )}
        </div>
        <div className="gap-space-3 flex min-w-0 flex-wrap items-center">
          <h1
            aria-label={title}
            className="type-title-xl-mono min-w-0 wrap-anywhere"
          >
            {shortenVoterId(title)}
          </h1>
          {address && (
            <Button
              variant="text"
              aria-label={t('copyAddress')}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(address);
                  setCopyState('copied');
                } catch {
                  setCopyState('failed');
                }
              }}
            >
              <Icon name="copy" size={20} />
              {t('copy')}
            </Button>
          )}
        </div>
        <p className="type-caption text-text-secondary">{t('stakeAddress')}</p>
        <p className="type-mono text-text-secondary wrap-anywhere select-all">
          {title}
        </p>
        <p role="status" className="type-body-small empty:hidden">
          {copyState !== 'idle' &&
            t(copyState === 'copied' ? 'copied' : 'copyFailed')}
        </p>
        {ownPage && (
          <p className="type-body-small font-semibold">{t('ownPage')}</p>
        )}
        <p className="type-body-small text-text-secondary">
          {t('publicHistory')}
        </p>
      </header>
      {content}
    </BreadcrumbNoticeFrame>
  );
}
