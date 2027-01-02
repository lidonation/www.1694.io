'use client';
import { useId, useState, type ReactNode } from 'react';
import { useLocale, useNow } from 'next-intl';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { Money } from '@/components/formatting/Money';
import { DateValue, TimeOfDay } from '@/components/formatting/Values';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { cx, focusRing } from '@/components/ui/classes';
import { toggleOnActivationKey } from '@/components/ui/collapsibleKeys';
import { ExternalLink } from '@/components/ui/ExternalLink';
import type { BadgeProps } from '@/components/ui/feedback.types';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { usePreferences } from '@/hooks/usePreferences';
import { externalHandoff } from '@/lib/external/urls';
import { longDateValue } from '@/lib/valueFormatters';
import {
  contractFlows,
  milestoneRows,
  milestoneState,
  readingProblem,
  unitAmount,
  type ContractAsset,
  type MilestoneRow,
  type MilestoneState,
  type ProjectEvidence,
  type TrackedMilestone,
  type TrackingProblem,
  type TreasuryReading,
  type WholeContract,
} from '@/lib/treasuryTracking';
import { MilestoneEvidence } from './MilestoneEvidence';
import { useTrackingTranslations } from './useTrackingTranslations';

export function NotAvailable({ children }: { children?: ReactNode }) {
  const t = useTrackingTranslations();
  return (
    <div className="gap-space-2 flex min-w-0 flex-col items-start">
      <Badge kind="neutral" outlined mark="ring">
        {t('notAvailable')}
      </Badge>
      {children && <p className="type-body-small">{children}</p>}
    </div>
  );
}

/** When the figures were last read from the chain, and whether they are out of date. */
export function TrackingReading({ reading }: { reading: TreasuryReading }) {
  const t = useTrackingTranslations();
  const { state, readAt, block } = reading;
  if (!readAt) return null;
  const good = state === 'current' || state === 'stale';
  return (
    <div className="gap-space-2 flex min-w-0 flex-col">
      <div className="gap-space-2 type-caption text-text-secondary flex flex-wrap items-center">
        <p>
          {t.rich(good ? 'asOf' : 'lastGood', {
            date: () => <DateValue value={readAt} hideEpoch besideTime />,
            time: () => <TimeOfDay value={readAt} />,
          })}
          {block !== null && ` · ${t('block', { block })}`}
        </p>
        {CONFIGURED_NETWORK === 'preview' && <NetworkLabel network="mainnet" />}
      </div>
      {state === 'stale' && (
        <Alert kind="warning" title={t('staleTitle')} announce={false}>
          {t('stale')}
        </Alert>
      )}
    </div>
  );
}

/** The one reason why there are no project figures. */
export function TrackingUnavailable({
  problem,
  reading,
  labelled = false,
}: {
  problem: TrackingProblem;
  reading?: TreasuryReading | null;
  /** The figures above already read "Not available". */
  labelled?: boolean;
}) {
  const t = useTrackingTranslations();
  return (
    <div className="gap-space-2 flex min-w-0 flex-col">
      {labelled ? (
        <p className="type-body-small">{t(`problem.${problem}`)}</p>
      ) : (
        <NotAvailable>{t(`problem.${problem}`)}</NotAvailable>
      )}
      {problem === 'unbalanced' && reading && (
        <TrackingReading reading={reading} />
      )}
    </div>
  );
}

export const milestoneBadges: Record<
  MilestoneState,
  Omit<BadgeProps, 'children'>
> = {
  paid: { kind: 'success', mark: 'tick' },
  ready: { kind: 'info', mark: 'dot' },
  scheduled: { kind: 'neutral', mark: 'ring' },
  paused: { kind: 'warning', mark: 'square' },
  cancelled: { kind: 'danger', mark: 'dash' },
  replaced: { kind: 'neutral', mark: 'dash', outlined: true },
};
const states = Object.keys(milestoneBadges) as MilestoneState[];

const isWaiting = (state: MilestoneState) =>
  state === 'scheduled' || state === 'ready';
/** When a milestone can be paid from, or when its state last changed. */
export const milestoneDate = (row: MilestoneRow, state: MilestoneState) =>
  isWaiting(state) ? row.claimFrom : row.changedAt;

export function MilestoneAmounts({ amounts }: Pick<MilestoneRow, 'amounts'>) {
  return amounts.map(({ asset, amount }) => (
    <Money key={asset} currency={asset} value={amount} context="signing" />
  ));
}

export function MilestoneTransaction({
  txHash,
  state,
  milestone,
}: {
  txHash: string;
  state: MilestoneState;
  /** Names the milestone in the link's accessible name. */
  milestone: string;
}) {
  const t = useTrackingTranslations();
  const { explorer } = usePreferences().preferences;
  const waiting = isWaiting(state);
  return (
    <ExternalLink
      // The tracked contracts are on Mainnet on every site.
      handoff={externalHandoff('transaction', txHash, {
        explorer,
        network: 'mainnet',
      })}
      label={t(waiting ? 'lastChangeOf' : 'transactionOf', { milestone })}
    >
      {t(waiting ? 'lastChange' : 'transaction')}
    </ExternalLink>
  );
}

function Milestone({
  row,
  state,
  evidence,
}: {
  row: MilestoneRow;
  state: MilestoneState;
  evidence?: ProjectEvidence | null;
}) {
  const t = useTrackingTranslations();
  const locale = useLocale();
  const place = t('milestone', { position: row.position });
  const labelled = row.id !== String(row.position);
  const name = labelled ? row.id : place;
  const milestone = labelled && row.repeated ? `${name}, ${place}` : name;
  const date = milestoneDate(row, state);
  return (
    <li className="border-border-subtle gap-x-space-4 gap-y-space-2 py-space-3 flex min-w-0 flex-wrap items-start justify-between border-t">
      <div className="gap-space-1 flex min-w-0 flex-1 basis-40 flex-col">
        <div className="gap-space-2 flex min-w-0 flex-wrap items-center">
          <span
            className="type-body-strong wrap-anywhere"
            translate={labelled ? 'no' : undefined}
          >
            {name}
          </span>
          {labelled && row.repeated && (
            <span className="type-caption text-text-secondary">{place}</span>
          )}
          <Badge {...milestoneBadges[state]}>{t(`state.${state}`)}</Badge>
        </div>
        <p className="type-body-small text-text-secondary">
          {t.rich(`date.${state}`, {
            date: () => (
              <time dateTime={date}>{longDateValue(date, locale)}</time>
            ),
          })}
        </p>
      </div>
      <div className="gap-x-space-4 gap-y-space-1 flex w-full min-w-0 flex-wrap items-end justify-between sm:w-auto sm:flex-col sm:text-end">
        <div className="gap-space-1 type-body-small flex min-w-0 flex-col">
          <MilestoneAmounts amounts={row.amounts} />
        </div>
        <MilestoneTransaction
          txHash={row.txHash}
          state={state}
          milestone={milestone}
        />
      </div>
      <MilestoneEvidence
        evidence={evidence}
        position={row.position}
        name={milestone}
        state={state}
      />
    </li>
  );
}

function ProjectMilestones({
  project,
  milestones,
  evidence,
  defaultOpen,
}: {
  project: string;
  milestones: readonly TrackedMilestone[];
  evidence?: ProjectEvidence | null;
  defaultOpen: boolean;
}) {
  const t = useTrackingTranslations();
  const now = useNow().getTime();
  const [open, setOpen] = useState(defaultOpen);
  const rows = milestoneRows(milestones).map((row) => ({
    row,
    state: milestoneState(row, now),
  }));
  if (!rows.length) return null;
  const counts = states
    .map((state) => ({
      state,
      count: rows.filter((row) => row.state === state).length,
    }))
    .filter(({ count }) => count);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0">
      <h3 className="type-title-sm">
        <CollapsibleTrigger
          className={cx(
            'gap-space-3 flex min-h-11 w-full items-center justify-between text-start',
            focusRing,
          )}
          onKeyDown={toggleOnActivationKey(setOpen)}
        >
          <span>
            {t('milestoneCount', { count: rows.length })}{' '}
            <span className="sr-only" translate="no">
              {project}
            </span>
          </span>
          <span aria-hidden="true">{open ? '⌃' : '⌄'}</span>
        </CollapsibleTrigger>
      </h3>
      <p className="type-body-small text-text-secondary pb-space-3">
        {counts
          .map(({ state, count }) =>
            t('stateCount', { state: t(`state.${state}`), count }),
          )
          .join(' · ')}
      </p>
      <CollapsiblePanel keepMounted>
        <ol>
          {rows.map(({ row, state }) => (
            <Milestone
              key={row.position}
              row={row}
              state={state}
              evidence={evidence}
            />
          ))}
        </ol>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** Says when the figures of a project are not one action's alone. */
export function SharedProject({
  sharedWith = [],
}: {
  sharedWith?: readonly string[];
}) {
  const t = useTrackingTranslations();
  return (
    sharedWith.length > 0 && (
      <p className="type-body-small">
        {t('shared', { count: sharedWith.length })}
      </p>
    )
  );
}

/** What the chain says about one matched project. */
export function TrackedProject({
  project: { id, sharedWith, milestones, evidence },
  defaultOpen,
}: {
  project: {
    id: string;
    sharedWith?: readonly string[];
    milestones?: readonly TrackedMilestone[];
    evidence?: ProjectEvidence | null;
  };
  defaultOpen: boolean;
}) {
  return (
    <>
      <SharedProject sharedWith={sharedWith} />
      {milestones && (
        <ProjectMilestones
          project={id}
          milestones={milestones}
          evidence={evidence}
          defaultOpen={defaultOpen}
        />
      )}
    </>
  );
}

const ADA = 'lovelace';
const always: Record<'ada' | 'other', readonly string[]> = {
  ada: ['received', 'sentOut', 'returned', 'held'],
  // The Cardano treasury pays out ada only, and takes back ada only.
  other: ['sentOut', 'held'],
};

function AssetFigures({ asset }: { asset: ContractAsset }) {
  const t = useTrackingTranslations();
  const { unit, ticker, decimals } = asset;
  const unknown = ticker === unit;
  const shown = contractFlows.filter(
    (flow) =>
      asset[flow] !== '0' ||
      always[unit === ADA ? 'ada' : 'other'].includes(flow),
  );
  return (
    <div className="gap-space-2 flex min-w-0 flex-col">
      <h4 className="type-label wrap-anywhere" translate="no">
        {ticker}
      </h4>
      {unknown && (
        <p className="type-caption text-text-secondary">{t('smallestUnit')}</p>
      )}
      <dl className="gap-space-2 flex flex-col">
        {shown.map((flow) => (
          <div
            key={flow}
            className="type-body-small gap-x-space-4 flex min-w-0 flex-wrap justify-between"
          >
            <dt className="text-text-secondary">{t(`flow.${flow}`)}</dt>
            <dd className="min-w-0 text-end">
              <Money
                currency={unknown ? null : ticker}
                value={unitAmount(asset[flow], decimals)}
                context="signing"
              />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ContractFigures({ contract }: { contract: WholeContract }) {
  const t = useTrackingTranslations();
  const { reading, assets, uncollected } = contract;
  if (!assets) {
    const problem = readingProblem(reading) ?? 'not-read';
    return <TrackingUnavailable problem={problem} reading={reading} />;
  }
  return (
    <>
      <TrackingReading reading={reading} />
      {assets.map((asset) => (
        <AssetFigures key={asset.unit} asset={asset} />
      ))}
      {uncollected !== null && uncollected !== '0' && (
        <p className="type-body-small">
          {t('uncollected')}:{' '}
          <Money value={unitAmount(uncollected, 6)} context="signing" />
        </p>
      )}
    </>
  );
}

/** What each matched contract received and did, for an action with no project of its own. */
export function WholeContracts({
  contracts,
}: {
  contracts: readonly WholeContract[];
}) {
  const t = useTrackingTranslations();
  const id = useId();
  return contracts.map((contract) => {
    const { instanceId, label } = contract;
    const heading = `${id}-${instanceId}`;
    return (
      <section
        key={instanceId}
        aria-labelledby={heading}
        className="border-border-subtle gap-space-3 pt-space-4 flex min-w-0 flex-col border-t"
      >
        <h3 id={heading} className="type-title-sm min-w-0">
          {t('wholeContract')}{' '}
          <span
            className={cx(!label && 'type-mono', 'wrap-anywhere')}
            translate="no"
          >
            {label ?? instanceId}
          </span>
        </h3>
        <p className="type-body-small">{t('wholeContractNote')}</p>
        <ContractFigures contract={contract} />
      </section>
    );
  });
}
