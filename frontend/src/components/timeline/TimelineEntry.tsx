'use client';

import './activity-colors.css';

import {
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type HTMLAttributes,
} from 'react';
import { useTranslations } from 'next-intl';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { usePulseGroup } from '@/hooks/usePulseGroup';
import { BudgetBallotEntry } from './BudgetBallotEntry';
import { BeforeGovernanceEntry } from './BeforeGovernanceEntry';
import { TreasuryMovementEntry } from './TreasuryMovementEntry';
import { homeTimelineEntry } from '@/lib/homeActivity';
import { HOME_DELEGATION_MIN_ADA } from '../../../types/activity';
import type { SiteWideDelegationSummary } from './delegationBundle.types';
import { Button as UiButton } from '@ui-sdk/react/button';
import type { DelegationTarget } from '../../../../backend/src/common/drep-timeline.contract';
import type { TimelineApiEntry } from '../../../types/drep-timeline';
import { Money, moneyValues } from '@/components/formatting/Money';
import { DateValue, TimeOfDay } from '@/components/formatting/Values';
import { GovernanceReferenceCompact } from '@/components/governance/GovernanceReferenceCompact';
import { ExplorerLink } from '@/components/ui/ExternalLink';
import { Link } from '@/components/ui/Link';
import { Badge } from '@/components/ui/Badge';
import { AutomatedVotingOptionDelegationId } from '@/models/enums';
import { cx, focusRing, outlinedControl } from '@/components/ui/classes';
import { accountDestinations } from '@/components/layout/header.types';
import { timelineVoteReference } from '@/lib/governanceReference';
import type { TimelineVoteSource } from '@/lib/governanceReference.types';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import {
  isTimelineDelegation,
  orderedBundleMembers,
  timelineNoteId,
} from '@/lib/timeline';
import { sourceLanguage } from '@/lib/sourceLanguage';
import { profileTabPath, drepLinkPath } from '@/lib/profileTabs';
import type { GovernanceReference } from '@/lib/governanceReference.types';
import { Link as LocaleLink } from '@/navigation';
import dynamic from 'next/dynamic';
import { SignedAdaAmount } from './SignedAdaAmount';
import {
  ActivityDRepIdentity,
  ActivityStakeIdentity,
} from './ActivityHandleIdentity';

const NoteRationaleEntry = dynamic(
  () =>
    import('@/components/votes/NoteRationaleEntry').then(
      (module) => module.NoteRationaleEntry,
    ),
  { ssr: false },
);

export interface TimelineDRep {
  id: string;
  name: string | null;
}
function useAutomaticDrepName() {
  const t = useTranslations('directory.list');
  return (id?: string) => {
    if (id === AutomatedVotingOptionDelegationId.abstain) return t('abstain');
    if (id === AutomatedVotingOptionDelegationId.no_confidence)
      return t('noConfidence');
    return null;
  };
}

export interface TimelineEntryProps {
  entry: TimelineApiEntry;
  drepId: string;
  chainEpoch?: number | null;
  drep?: TimelineDRep;
  showAllTimes?: boolean;
  voteReference?: GovernanceReference;
  omitUnknownStatus?: boolean;
  articleProps?: HTMLAttributes<HTMLElement>;
  /** Set once when the entry lands after the view first rendered. */
  arrival?: 'chain' | 'site';
}
const short = (value: string) =>
  value.length > 30 ? `${value.slice(0, 16)}…${value.slice(-10)}` : value;
const BUNDLE_PAGE_SIZE = 10;
const PROFILE_TITLES = new Map([
  ['registration', 'registered'],
  ['retirement', 'retired'],
  ['profile_claim', 'claimed'],
]);

export function DelegationContext({
  target,
  leaving,
  rowKey = '',
}: {
  target?: DelegationTarget;
  leaving: boolean;
  rowKey?: string;
}) {
  const t = useTranslations('timeline');
  const pulse = useTranslations('pulse');
  if (!target || target.kind === 'unknown') return null;
  if (target.kind === 'none') return <p>{t(leaving ? 'stopped' : 'first')}</p>;
  if (!('id' in target)) return null;
  const direction = t(leaving ? 'to' : 'from');
  if (target.kind === 'drep')
    return (
      <div>
        <p>{direction}</p>
        <ActivityDRepIdentity
          id={target.id}
          name={target.name}
          fallback={pulse('noDrepName')}
          rowKey={rowKey}
        />
      </div>
    );
  const name = t(target.kind === 'always_abstain' ? 'abstain' : 'noConfidence');
  return (
    <p>
      {direction}{' '}
      <Link inline href={drepLinkPath(target.id)}>
        {name}
      </Link>
    </p>
  );
}

export function TimelineSignedAmount({ entry }: { entry: TimelineApiEntry }) {
  return (
    <SignedAdaAmount
      lovelace={
        entry.type === 'stake_change' ? entry.deltaLovelace : entry.total_stake
      }
      negative={entry.type === 'undelegation'}
    />
  );
}

function DelegationBody({
  entry,
  compact = false,
  headingId,
}: {
  entry: TimelineApiEntry;
  compact?: boolean;
  headingId?: string;
}) {
  const t = useTranslations('timeline');
  const leaving = entry.type === 'undelegation';
  const changed = entry.type === 'stake_change';
  const decreased = entry.deltaLovelace?.startsWith('-') ?? false;
  let title = 'join';
  if (leaving) title = 'leave';
  if (changed) title = decreased ? 'decrease' : 'increase';
  const address = entry.stake_address;
  let context = null;
  if (
    changed &&
    entry.stakeAfterLovelace !== null &&
    entry.stakeAfterLovelace !== undefined
  )
    context = (
      <p>
        {t('now')} <Money lovelace={entry.stakeAfterLovelace} />
      </p>
    );
  if (!changed)
    context = (
      <DelegationContext
        target={leaving ? entry.to : entry.from}
        leaving={leaving}
        rowKey={entry.id}
      />
    );
  let addressLine = null;
  if (address) {
    let text: ReactNode = short(address);
    if (compact)
      text = (
        <Link
          href={accountDestinations.voter(address)}
          aria-label={t('voterPageName', { address })}
        >
          {text}
        </Link>
      );
    addressLine = (
      <>
        <ActivityStakeIdentity address={address} rowKey={entry.id}>
          {compact ? <p className="font-mono">{text}</p> : null}
        </ActivityStakeIdentity>
        <p>
          <TimelineSignedAmount entry={entry} />
        </p>
      </>
    );
  }
  return (
    <div className="type-body-small gap-space-2 flex min-w-0 flex-col wrap-anywhere">
      {!compact ? (
        <h4 id={headingId} className="type-label">
          {t(title)}
        </h4>
      ) : null}
      {addressLine ?? <p>{t('notAvailable')}</p>}
      {context}
      {address && !compact ? (
        <span className="inline-flex min-h-11 items-center">
          <Link
            href={accountDestinations.voter(address)}
            aria-label={t('voterPageName', { address })}
          >
            {t('voterPage')}
          </Link>
        </span>
      ) : null}
    </div>
  );
}

export function TimelineDelegationBundle({
  entry,
  siteWide,
}: {
  entry: TimelineApiEntry;
  siteWide?: SiteWideDelegationSummary;
}) {
  const t = useTranslations('timeline');
  const pulse = useTranslations('pulse');
  const profile = useTranslations('profileStates');
  const automaticDrepName = useAutomaticDrepName();
  const [visible, setVisible] = useState(0);
  const group = usePulseGroup(siteWide?.day, siteWide?.drep, visible > 0);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const moreHadFocus = useRef(false);
  // Settle each page before another click can update the focus flag; a deferred
  // effect from the previous page could otherwise consume the next click.
  useLayoutEffect(() => {
    if (!moreHadFocus.current || group.loading) return;
    moreHadFocus.current = false;
    if (more.current) return;
    (group.error ? retry.current : trigger.current)?.focus();
  }, [group.loading, group.error, group.nextCursor]);
  const members = orderedBundleMembers(entry.items ?? []);
  const count = entry.count ?? members.length;
  const collapse = () => {
    if (list.current?.contains(document.activeElement))
      trigger.current?.focus();
    setVisible(0);
  };
  const memberLabel = (member: TimelineApiEntry) => {
    if (member.type === 'undelegation') return 'left';
    if (member.type === 'stake_change')
      return member.deltaLovelace?.startsWith('-') ? 'decreased' : 'increased';
    return 'joined';
  };
  const memberArrow = (member: TimelineApiEntry) => {
    if (member.type === 'undelegation') return '↗';
    if (member.type === 'stake_change') return '↕';
    return '↙';
  };
  let net: ReactNode = null;
  if (entry.netLovelace !== null && entry.netLovelace !== undefined)
    net = (
      <>
        {' '}
        · {t('net')} <SignedAdaAmount lovelace={entry.netLovelace} />
      </>
    );
  let moreControl: ReactNode = null;
  if (siteWide && group.nextCursor && !group.error) {
    moreControl = (
      <UiButton
        ref={more}
        disabled={group.loading}
        focusableWhenDisabled
        onClick={() => {
          moreHadFocus.current = document.activeElement === more.current;
          group.load();
        }}
        className={cx('min-h-11 underline', focusRing)}
      >
        {pulse('moreDelegations')}
      </UiButton>
    );
  } else if (!siteWide && visible < members.length) {
    moreControl = (
      <UiButton
        className={cx('min-h-11 underline', focusRing)}
        onClick={() => {
          if (visible + BUNDLE_PAGE_SIZE >= members.length)
            trigger.current?.focus();
          setVisible((value) => value + BUNDLE_PAGE_SIZE);
        }}
      >
        {t('showMore', {
          count: Math.min(BUNDLE_PAGE_SIZE, members.length - visible),
        })}
      </UiButton>
    );
  }
  return (
    <Collapsible
      open={visible > 0}
      onOpenChange={(open) =>
        open ? setVisible(BUNDLE_PAGE_SIZE) : collapse()
      }
      className="type-body-small gap-space-2 flex min-w-0 flex-col"
    >
      <h4 id={siteWide?.titleId} className="type-label">
        {siteWide
          ? pulse('smallDelegations', { count })
          : t('bundle', { count })}
      </h4>
      {siteWide ? (
        <div className="gap-x-space-3 gap-y-space-1 flex flex-wrap items-baseline">
          <p>
            {pulse.rich(
              'underFloor',
              moneyValues({
                amount: { value: HOME_DELEGATION_MIN_ADA, context: 'plain' },
              }),
            )}
          </p>
          <p>
            <SignedAdaAmount lovelace={entry.total_stake} />
          </p>
          {siteWide.drepCount !== undefined ? (
            <p>{pulse('toDreps', { count: siteWide.drepCount })}</p>
          ) : null}
        </div>
      ) : (
        <p>
          {t('bundleSummary', {
            joined: entry.joinedCount ?? 0,
            left: entry.leftCount ?? 0,
          })}
          {entry.stakeChangeCount
            ? ` · ${t('changedStake', { count: entry.stakeChangeCount })}`
            : null}
          {net}
        </p>
      )}
      <CollapsibleTrigger
        ref={trigger}
        aria-label={
          siteWide?.dayLabel
            ? pulse('showGroup', { count, day: siteWide.dayLabel })
            : undefined
        }
        className={cx('min-h-11 self-start underline', focusRing)}
      >
        {t('showAll', { count })}
      </CollapsibleTrigger>
      <CollapsiblePanel
        keepMounted
        render={<ul ref={list} />}
        className="border-border-subtle divide-border-subtle ps-space-4 flex flex-col divide-y border-s"
      >
        {siteWide
          ? (visible > 0 ? group.items : []).map((member) => {
              const automaticName = automaticDrepName(member.drep.id);
              return (
                <li
                  key={member.id}
                  className="gap-space-2 py-space-3 flex min-w-0 flex-col wrap-anywhere"
                >
                  {automaticName ? (
                    <>
                      <Link href={drepLinkPath(member.drep.id)}>
                        {automaticName}
                      </Link>
                      <span className="self-start">
                        <Badge kind="info">{profile('automatic')}</Badge>
                      </span>
                    </>
                  ) : (
                    <ActivityDRepIdentity
                      id={member.drep.id}
                      name={member.drep.name}
                      fallback={pulse('noDrepName')}
                      rowKey={member.id}
                    />
                  )}
                  <DelegationBody entry={homeTimelineEntry(member)} compact />
                </li>
              );
            })
          : members.slice(0, visible).map((member) => (
              <li key={member.id} className="py-space-3">
                <p className="type-caption text-text-secondary">
                  <span aria-hidden="true">{memberArrow(member)}</span>
                  {t(memberLabel(member))}
                </p>
                <DelegationBody entry={member} compact />
              </li>
            ))}
      </CollapsiblePanel>
      {siteWide ? (
        // Stays mounted so screen readers announce each loading or failed read.
        <p role="status" className="empty:sr-only">
          {visible > 0 && group.loading ? pulse('loadingDelegations') : null}
          {visible > 0 && group.error ? pulse('failedDelegations') : null}
        </p>
      ) : null}
      {siteWide && visible > 0 && group.error ? (
        <div>
          <UiButton
            ref={retry}
            onClick={group.load}
            className={cx('min-h-11 underline', focusRing)}
          >
            {pulse('retry')}
          </UiButton>
        </div>
      ) : null}
      {visible > 0 && (
        <div className="gap-space-3 flex flex-wrap">
          {moreControl}
          <UiButton
            className={cx('min-h-11 underline', focusRing)}
            onClick={() => {
              trigger.current?.focus();
              collapse();
            }}
          >
            {t('showFewer')}
          </UiButton>
        </div>
      )}
    </Collapsible>
  );
}

export function TimelineEntry({
  entry,
  drepId,
  chainEpoch,
  drep,
  showAllTimes = false,
  voteReference,
  omitUnknownStatus = false,
  articleProps,
  arrival,
}: TimelineEntryProps) {
  const headingId = useId();
  const Root = articleProps ? 'article' : 'li';
  const t = useTranslations('timeline');
  const labels = useTranslations('homePanels');
  const profile = useTranslations('profileStates');
  const automaticName = useAutomaticDrepName()(drep?.id);
  const name = automaticName || drep?.name?.trim();
  const drepName = name || labels('noName');
  const type = entry.type;
  const donation = type === 'treasury_donation';
  const treasury = type === 'treasury_movement' && entry.treasury;
  const beforeGovernance =
    type === 'treasury_before_governance' && entry.beforeGovernance;
  const pulse = useTranslations('pulse');
  const vote = type === 'voting_activity';
  const note = type === 'note';
  const bundle = type === 'bundled_delegations';
  const delegation = isTimelineDelegation(type);
  const claim = type === 'profile_claim';
  const poll = type === 'poll_published' || type === 'poll_response';
  const ballot = type === 'budget_ballot_vote' && entry.ballot;
  const profileTitle = t(PROFILE_TITLES.get(type ?? '') ?? 'updatedProfile');
  let originKey = 'profileOrigin';
  if (claim) originKey = 'claimOrigin';
  if (delegation) originKey = 'delegationOrigin';
  if (note) originKey = 'noteOrigin';
  if (vote) originKey = 'voteOrigin';
  if (poll)
    originKey = type === 'poll_published' ? 'pollPublished' : 'pollResponse';
  if (ballot) originKey = 'budgetBallotOrigin';
  const origin = t(originKey);
  const reference = vote
    ? (voteReference ??
      timelineVoteReference(entry as TimelineVoteSource, chainEpoch))
    : null;
  const title = entry.title || entry.id;
  const context = reference?.title || reference?.id || entry.id;
  const body = () => {
    if (ballot)
      return (
        <BudgetBallotEntry
          ballot={ballot}
          drepId={drepId}
          headingId={articleProps ? headingId : undefined}
        />
      );
    if (poll) {
      const target = entry.poll;
      return (
        <h4
          id={articleProps ? headingId : undefined}
          className="reference-title type-title-sm wrap-anywhere"
        >
          {target &&
          /^[0-9a-f]{64}$/.test(target.txHash) &&
          Number.isInteger(target.index) &&
          target.index >= 0 ? (
            <LocaleLink
              href={`/cardano-governance-surveys/${target.txHash}/${target.index}`}
            >
              {target.title || t('viewPoll')}
            </LocaleLink>
          ) : (
            origin
          )}
        </h4>
      );
    }
    if (treasury)
      return (
        <TreasuryMovementEntry
          treasury={treasury}
          headingId={articleProps ? headingId : undefined}
        />
      );
    if (beforeGovernance)
      return (
        <BeforeGovernanceEntry
          item={beforeGovernance}
          headingId={articleProps ? headingId : undefined}
        />
      );
    if (donation) {
      const donationTitle = pulse('treasuryDonation');
      const amount = lovelaceAdaValue(entry.donationLovelace);
      return (
        <div className="gap-space-2 flex flex-col">
          <h4 id={articleProps ? headingId : undefined} className="type-label">
            {donationTitle}
          </h4>
          {amount !== null ? <Money value={amount} /> : null}
          {entry.txHash ? (
            <span className="inline-flex min-h-11 items-center">
              <ExplorerLink
                kind="transaction"
                id={entry.txHash}
                label={t('transactionName', { event: donationTitle })}
              >
                {t('transaction')}
              </ExplorerLink>
            </span>
          ) : null}
        </div>
      );
    }
    if (reference)
      return (
        <GovernanceReferenceCompact
          reference={reference}
          drepId={drepId}
          headingLevel={4}
          headingId={articleProps ? headingId : undefined}
          linkContext={context}
          showStatus={!omitUnknownStatus || reference.status !== 'unknown'}
        />
      );
    if (note) {
      let audience: ReactNode = null;
      if (['delegators', 'myself', 'only_me'].includes(entry.visibility ?? ''))
        audience = (
          <p className="type-caption-strong">
            {t(
              entry.visibility === 'delegators' ? 'delegatorsOnly' : 'onlyYou',
            )}
          </p>
        );
      return (
        <div className="reference-card-container min-w-0">
          <div className="timeline-note-layout gap-space-2 flex min-w-0 flex-col">
            {audience}
            <h4
              id={articleProps ? headingId : undefined}
              className="reference-title type-title-sm wrap-anywhere"
              translate="no"
              lang={sourceLanguage(title)}
            >
              {title}
            </h4>
            {entry.preview ? (
              <p
                className="timeline-note-excerpt type-body-small line-clamp-2 wrap-anywhere"
                translate="no"
                lang={sourceLanguage(entry.preview ?? '')}
              >
                {entry.preview}
              </p>
            ) : null}
            {drepId ? (
              <span className="reference-left gap-space-3 inline-flex min-h-11 flex-wrap items-center">
                <Link
                  href={`${profileTabPath(drepId, 'notes')}/${encodeURIComponent(timelineNoteId(typeof entry.noteId === 'string' ? entry.noteId : entry.id))}`}
                  aria-label={
                    drep?.name?.trim()
                      ? t('readNoteByName', { title, author: drepName })
                      : t('readNoteName', { title })
                  }
                >
                  {t('readNote')}
                </Link>
                <NoteRationaleEntry
                  drepId={drepId}
                  noteId={Number(
                    timelineNoteId(
                      typeof entry.noteId === 'string'
                        ? entry.noteId
                        : entry.id,
                    ),
                  )}
                  title={title}
                />
              </span>
            ) : null}
          </div>
        </div>
      );
    }
    if (bundle) return <TimelineDelegationBundle entry={entry} />;
    if (delegation)
      return (
        <DelegationBody
          headingId={articleProps ? headingId : undefined}
          entry={entry}
        />
      );
    return (
      <div className="gap-space-2 flex flex-col">
        <h4 className="type-label">{profileTitle}</h4>
        {!claim && entry.txHash && (
          <span className="inline-flex min-h-11 items-center">
            <ExplorerLink
              kind="transaction"
              id={entry.txHash}
              label={t('transactionName', { event: profileTitle })}
            >
              {t('transaction')}
            </ExplorerLink>
          </span>
        )}
      </div>
    );
  };
  return (
    <Root
      {...articleProps}
      aria-labelledby={articleProps ? headingId : undefined}
      data-entry-id={entry.id}
      data-timeline-arrival={arrival}
      className={cx(
        'gap-space-3 py-space-4 grid min-w-0 md:grid-cols-[7.5rem_minmax(0,1fr)]',
        showAllTimes && 'relative',
      )}
    >
      <div
        className={cx(
          'type-caption text-text-secondary min-w-0',
          showAllTimes && 'pe-28 md:pe-0',
        )}
      >
        <DateValue value={entry.timestamp} epoch={entry.epochNo} />
        {showAllTimes ? (
          <span
            className={cx(
              'absolute end-0 top-4',
              note ? 'md:end-4 md:top-8' : 'md:end-0 md:top-4',
            )}
          >
            <TimeOfDay value={entry.timestamp} />
          </span>
        ) : null}
      </div>
      <div
        data-timeline-rail={type ?? ''}
        className="ps-space-5 before:rounded-pill relative min-w-0 border-s-2 before:absolute before:-start-1.5 before:top-1.5 before:size-2.5"
      >
        <div
          className={cx(
            'min-w-0',
            note &&
              'bg-status-info-bg border-status-info rounded-small p-space-4 border-s-4',
          )}
        >
          <p
            className={cx(
              'type-caption-strong text-text-secondary mb-space-2 gap-x-space-3 gap-y-space-1 flex flex-wrap items-center',
              showAllTimes && 'md:pe-space-9',
            )}
          >
            {donation || treasury || beforeGovernance
              ? pulse('treasuryDonationOrigin')
              : origin}
            {vote && !showAllTimes ? (
              <TimeOfDay value={entry.timestamp} />
            ) : null}
          </p>
          {drep && !automaticName ? (
            <div className="mb-space-2">
              <ActivityDRepIdentity
                id={drep.id}
                name={drep.name}
                fallback={labels('noName')}
                linkLabel={t('viewDrep', { name: drepName, id: drep.id })}
                rowKey={entry.id}
              />
            </div>
          ) : drep ? (
            <p className="mb-space-2 gap-x-space-3 gap-y-space-1 flex flex-wrap items-center">
              <Link
                href={drepLinkPath(drep.id)}
                aria-label={t('viewDrep', { name: drepName, id: drep.id })}
              >
                {automaticName}
              </Link>
              <Badge kind="info">{profile('automatic')}</Badge>
            </p>
          ) : null}
          {body()}
        </div>
      </div>
    </Root>
  );
}
