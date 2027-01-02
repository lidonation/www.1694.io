'use client';
import { Money, moneyValues } from '@/components/formatting/Money';
import { AddressHandleIdentity } from '@/components/molecules/AddressHandleIdentity';
import { AttributedEntityLine } from '@/components/entities/AttributedEntityLine';
import type { EntityAttribution } from '@/lib/entityAttribution';
import Image from 'next/image';
import { mobileDestinations } from '@/components/layout/mobile-menu.types';
import { useId, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { scrollToActionTabs, showActionTab } from '@/lib/actionWorkTab';
import { entityPath } from '@/lib/entityRoutes';
import { recordHandoff } from '@/lib/external/recordHandoff';
import { FigureBySource } from '@/components/budget/FigureBySource';
import {
  FundingFigures,
  type FundingFigure,
} from '@/components/budget/FundingFigures';
import { FigureStub } from '@/components/budget/FigureStub';
import { BudgetBar } from '@/components/budget/BudgetBar';
import {
  NotAvailable,
  SharedProject,
  TrackingReading,
  TrackingUnavailable,
  WholeContracts,
} from '@/components/budget/TreasuryTracking';
import { matchedProjects, trackingProblem } from '@/lib/treasuryTracking';
import { useSummaryTranslations } from '@/components/budget/useSummaryTranslations';
import { longDateValue } from '@/lib/valueFormatters';
import type { BudgetFigureValue } from '@/components/budget/figures.types';
import type {
  ActionCards,
  ActionFigure,
} from '@/services/requests/governanceActionCards.contract';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import {
  ActionCard,
  ActionCopyValue,
  useActionCardTranslations,
} from './ActionCard';

function adaLovelace(value: number): string | null {
  const raw = Math.round(value * 1_000_000);
  return Number.isSafeInteger(raw) ? String(raw) : null;
}
const partKeys = ['paid', 'scheduled', 'paused', 'cancelled'] as const;
const partsOf = (parts: Record<(typeof partKeys)[number], number>) =>
  partKeys.map((key) => ({ key, value: adaLovelace(parts[key]) }));
export function ActionAmount({ value }: { value: string }) {
  return <Money lovelace={value} variant="figure" context="signing" />;
}
type LimitShare = NonNullable<
  NonNullable<ActionCards['treasury']>['netChangeLimit']
>;
/** The award's share of the Net Change Limit, drawn as a ring and stated in words. */
function LimitShareRing({
  limit,
  children,
}: {
  limit: LimitShare;
  children: ReactNode;
}) {
  const t = useActionCardTranslations();
  const locale = useLocale();
  const share = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 1,
  });
  // A withdrawal is never zero, so a share that rounds to 0.0 is under 0.1%.
  const percent =
    limit.sharePercent > 0
      ? share.format(limit.sharePercent / 100)
      : `<${share.format(0.001)}`;
  const arc = Math.min(limit.sharePercent, 100);
  const handoff = recordHandoff(limit.url, 'GovTool');
  return (
    <div className="gap-space-4 flex min-w-0 flex-wrap items-center">
      <div className="relative grid size-24 shrink-0 place-items-center">
        <svg
          viewBox="0 0 40 40"
          aria-hidden
          className="absolute inset-0 size-full -rotate-90"
        >
          <circle
            cx="20"
            cy="20"
            r="16"
            fill="none"
            className="stroke-border-subtle"
            strokeWidth="5"
          />
          <circle
            cx="20"
            cy="20"
            r="16"
            fill="none"
            className="stroke-action-primary"
            strokeWidth="5"
            pathLength="100"
            strokeDasharray={`${arc} 100`}
          />
        </svg>
        <span className="type-title-sm" aria-hidden>
          {percent}
        </span>
      </div>
      <div className="gap-space-1 flex min-w-0 flex-1 basis-40 flex-col">
        {children}
        <p className="type-body-small">
          {t.rich('limitShare', {
            percent,
            ...moneyValues({
              limit: { lovelace: limit.amountLovelace, context: 'headline' },
            }),
          })}
        </p>
        <p className="type-caption text-text-secondary">
          {t('limitPeriod', { from: limit.firstEpoch, to: limit.lastEpoch })}
        </p>
        {handoff && <ExternalLink label={t('limitAction')} handoff={handoff} />}
      </div>
    </div>
  );
}
function SourceFigure({
  figure,
  metric,
  groupName,
}: {
  figure: ActionFigure | null;
  metric: string;
  groupName: string;
}) {
  const t = useActionCardTranslations();
  if (
    !figure ||
    figure.availability === 'not published' ||
    figure.availability === 'not imported'
  )
    return <FigureStub metric={metric} state="not-published" />;
  if (figure.availability === 'not attributable')
    return (
      <>
        <strong>{t('notAttributable')}</strong>
        <p className="type-body-small text-text-secondary">
          {t('aggregateReturn', { group: groupName })}
        </p>
      </>
    );
  if (!('value' in figure))
    return <FigureStub metric={metric} state="not-published" />;
  const raw = adaLovelace(figure.value);
  const value: BudgetFigureValue =
    raw === null
      ? { kind: 'token', ticker: 'ADA', amount: String(figure.value) }
      : { kind: 'ada', lovelace: raw };
  const s = {
    id: 'record',
    label: figure.source.name,
    readAt: figure.source.readAt,
    value,
  };
  const onChain =
    figure.availability === 'measured' && figure.mark === 'verified';
  return (
    <FigureBySource
      metric={metric}
      groupName={groupName}
      chain={onChain ? s : undefined}
      groupReports={!onChain}
      reports={onChain ? [] : [s]}
    />
  );
}
const trackingKeys = {
  project: 'trackedProject',
  contract: 'trackedContract',
  wallet: 'trackedWallet',
  unmatched: 'trackedUnmatched',
} as const;
type Treasury = NonNullable<ActionCards['treasury']>;
/** Which vendor projects this withdrawal paid, or why none is listed. */
function TrackedProjects({
  tracking,
  contracts,
  explained,
}: {
  tracking: NonNullable<Treasury['tracking']>;
  contracts: NonNullable<Treasury['distribution']>['contracts'];
  /** The reason is already given beside "Not available". */
  explained: boolean;
}) {
  const t = useActionCardTranslations();
  const id = useId();
  const vendors = [
    ...new Map(
      tracking.matches.flatMap(({ vendor }) =>
        vendor ? [[vendor.slug, vendor] as const] : [],
      ),
    ).values(),
  ];
  const listed = tracking.state === 'project';
  if (explained && !listed && !vendors.length) return null;
  return (
    <div className="gap-space-2 flex min-w-0 flex-col">
      {(listed || !explained) && (
        <p id={id} className="type-body-small text-text-secondary">
          {t(trackingKeys[tracking.state])}
        </p>
      )}
      {listed && (
        <ul aria-labelledby={id} className="gap-space-4 flex min-w-0 flex-col">
          {matchedProjects(tracking.matches, contracts).map(
            ({ key, projectId, contract }) => (
              <li key={key} className="gap-space-2 flex min-w-0 flex-col">
                <span className="type-mono wrap-anywhere" translate="no">
                  {projectId}
                </span>
                {contract?.title && (
                  <span className="type-body-small" lang="und" translate="no">
                    {contract.title}
                  </span>
                )}
                <SharedProject sharedWith={contract?.sharedWith} />
              </li>
            ),
          )}
        </ul>
      )}
      {vendors.map(({ slug, name }) => (
        <p key={slug} className="type-body-small">
          {t.rich('trackedVendor', {
            vendor: () => (
              <Link href={entityPath(slug)}>
                <span lang="und" translate="no">
                  {name}
                </span>
              </Link>
            ),
          })}
        </p>
      ))}
    </div>
  );
}
/** Opens the tab in place; in a new tab or window it is an ordinary link. */
function WorkDoneLink({ path }: { path: string }) {
  const t = useTranslations('governanceActionWork');
  return (
    <div>
      <Link
        href={path}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
            return;
          event.preventDefault();
          showActionTab(true);
          scrollToActionTabs();
        }}
      >
        {t('see')}
      </Link>
    </div>
  );
}
/** Requested, awarded and distributed at the head of a treasury withdrawal. */
export function ActionFundingFigures({
  record: { status, treasury },
}: {
  record: Pick<GovernanceActionDetailRecord, 'status' | 'treasury'>;
}) {
  if (!treasury) return null;
  const { withdrawals, awarded, distributed } = treasury;
  const requested: FundingFigure =
    treasury.withdrawalsAvailability === 'not published'
      ? { missing: 'not-published' }
      : {
          lovelace: withdrawals.reduce(
            (sum, { amountLovelace }) => sum + BigInt(amountLovelace),
            BigInt(0),
          ),
        };
  let granted: FundingFigure = { lovelace: 0 };
  let paid: FundingFigure = { lovelace: 0 };
  if (status === 'voting' || status === 'ratified')
    granted = paid = { missing: 'not-decided' };
  else if (status === 'enacted') {
    granted =
      'amountLovelace' in awarded
        ? { lovelace: awarded.amountLovelace }
        : { missing: 'not-published' };
    // Where the chain is read, a missing figure is never the organisation's to publish.
    if (distributed && 'value' in distributed)
      paid = { value: distributed.value };
    else if (treasury.distribution?.basis) paid = { missing: 'not-available' };
    else
      paid = {
        missing:
          distributed?.availability === 'not imported'
            ? 'not-imported'
            : 'not-published',
      };
  }
  return (
    <FundingFigures
      requested={requested}
      awarded={granted}
      distributed={paid}
    />
  );
}
export function ActionTreasury({
  treasury,
  status,
  groupName,
  workPath,
}: {
  treasury: ActionCards['treasury'];
  status: 'voting' | 'ratified' | 'enacted' | 'expired' | 'dropped';
  groupName: string;
  /** The address of its milestones, for an action that has them on a tab. */
  workPath?: string;
}) {
  const t = useActionCardTranslations();
  const summary = useSummaryTranslations();
  if (!treasury) return null;
  const enacted = status === 'enacted';
  const awaiting = status === 'voting' || status === 'ratified';
  const d = treasury.distribution;
  const milestone = d?.mode === 'milestones';
  const problem = enacted && d ? trackingProblem(d) : null;
  // Where the chain is read, a missing figure is never the organisation's to publish.
  const tracked = Boolean(d?.basis);
  const wholeContracts = d?.wholeContracts ?? [];
  const parts: Array<{
    key: 'paid' | 'scheduled' | 'paused' | 'cancelled' | 'unmatched';
    value: string | null;
  }> =
    d?.mode === 'ada' && d.availability === 'measured' && d.parts
      ? partsOf(d.parts)
      : [];
  const unmatched = d?.noMatchedContract;
  if (unmatched && 'value' in unmatched)
    parts.push({ key: 'unmatched', value: adaLovelace(unmatched.value) });
  let awarded: ReactNode = (
    <FigureStub metric={t('awarded')} state="not-published" />
  );
  if (!enacted) awarded = <ActionAmount value="0" />;
  else if ('amountLovelace' in treasury.awarded)
    awarded = <ActionAmount value={treasury.awarded.amountLovelace} />;
  const sourceFigure = (key: 'distributed' | 'returned') => {
    const figure = treasury[key];
    if (
      tracked &&
      (!figure ||
        figure.availability === 'not published' ||
        figure.availability === 'not imported')
    )
      return <NotAvailable />;
    return (
      <SourceFigure figure={figure} metric={t(key)} groupName={groupName} />
    );
  };
  let distributed = sourceFigure('distributed');
  if (milestone) {
    distributed = tracked ? (
      <NotAvailable />
    ) : (
      <FigureStub metric={t('distributed')} state="not-published" />
    );
    if (d.completed !== null && d.total !== null)
      distributed = (
        <>
          <strong className="type-title-sm">
            {t('milestones', { completed: d.completed, total: d.total })}
          </strong>
          <p className="type-body-small">
            {t('stablecoin', {
              currency:
                d.contracts
                  .filter((c) => c.currency !== 'ADA')
                  .map((c) => c.currency)
                  .filter((c, i, a) => a.indexOf(c) === i)
                  .join(', ') || t('unknown'),
            })}
          </p>
        </>
      );
  }
  const limit = enacted ? treasury.netChangeLimit : null;
  let paidToKey: 'paidTo' | 'toBePaid' | 'wouldBePaid' = 'wouldBePaid';
  if (enacted) paidToKey = 'paidTo';
  else if (awaiting) paidToKey = 'toBePaid';
  return (
    <ActionCard title={t('treasury')}>
      <div
        className={`gap-space-5 grid min-w-0 ${limit ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}
      >
        <div
          className={`gap-space-2 flex min-w-0 flex-col ${limit ? 'md:col-span-2' : ''}`}
        >
          <h3 className="type-caption-strong">{t('awarded')}</h3>
          {limit ? (
            <LimitShareRing limit={limit}>{awarded}</LimitShareRing>
          ) : (
            awarded
          )}
        </div>
        {enacted && (
          <>
            <div className="gap-space-2 flex min-w-0 flex-col">
              <h3 className="type-caption-strong">{t('distributed')}</h3>
              {distributed}
            </div>
            <div className="gap-space-2 flex min-w-0 flex-col">
              <h3 className="type-caption-strong">{t('returned')}</h3>
              {sourceFigure('returned')}
              {treasury.returned &&
                'value' in treasury.returned &&
                treasury.returned.value === 0 && (
                  <p className="type-body-small text-text-secondary">
                    {t('zeroReturn')}
                  </p>
                )}
            </div>
          </>
        )}
      </div>
      {!enacted && (
        <p className="type-body-small text-text-secondary">
          {t(awaiting ? 'awaiting' : 'notEnacted')}
        </p>
      )}
      {enacted &&
        d?.mode === 'ada' &&
        unmatched &&
        'value' in unmatched &&
        parts.length === 5 &&
        parts.every((p) => p.value !== null) && (
          <BudgetBar
            parts={parts.map((p) => ({
              key: p.key,
              value: p.value!,
              label: summary(p.key),
            }))}
            amount
          />
        )}
      {enacted &&
        !tracked &&
        d?.mode === 'ada' &&
        unmatched &&
        !('value' in unmatched) && (
          <FigureStub metric={t('unmatched')} state="not-published" />
        )}
      {enacted &&
        (d?.matched || wholeContracts.length > 0) &&
        treasury.tracking?.state !== 'project' && (
          <p className="type-body-small text-text-secondary">{t('matched')}</p>
        )}
      {problem && (
        <TrackingUnavailable labelled problem={problem} reading={d?.reading} />
      )}
      {enacted && !problem && d?.reading && (
        <TrackingReading reading={d.reading} />
      )}
      {enacted && treasury.tracking && (
        <TrackedProjects
          tracking={treasury.tracking}
          contracts={d?.contracts ?? []}
          explained={problem !== null}
        />
      )}
      {enacted && <WholeContracts contracts={wholeContracts} />}
      {workPath && <WorkDoneLink path={workPath} />}
      <h3 className="type-title-sm">{t(paidToKey)}</h3>
      {treasury.withdrawalsAvailability === 'not published' ? (
        <FigureStub metric={t('paidTo')} state="not-published" />
      ) : (
        <ul className="gap-space-4 flex min-w-0 flex-col">
          {treasury.withdrawals.map((w) => (
            <li key={w.address} className="gap-space-2 flex min-w-0 flex-col">
              <AddressHandleIdentity address={w.address}>
                <ActionCopyValue value={w.address} />
              </AddressHandleIdentity>
              <ActionAmount value={w.amountLovelace} />
              {w.isScript && (
                <span className="type-caption text-text-secondary">
                  {t('script')}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </ActionCard>
  );
}
export function ActionOrigin({
  origin,
  entity,
}: {
  origin: ActionCards['origin'];
  entity?: EntityAttribution | null;
}) {
  const t = useActionCardTranslations();
  const locale = useLocale();
  const decisionText = (p: ActionCards['origin']['proposals'][number]) => {
    const { finalTally, reportedPoll } = p.decision;
    if (
      finalTally?.yesSharePercent !== null &&
      finalTally?.yesSharePercent !== undefined
    )
      return t('pollFinal', {
        yes: finalTally.yesSharePercent,
        date: longDateValue(finalTally.capturedAt, locale) ?? t('unknown'),
      });
    if (reportedPoll)
      return t('pollReported', {
        yes: reportedPoll.yesShare,
        responses: reportedPoll.responses,
      });
    return t('decisionUnavailable');
  };
  const group = (
    m:
      | ActionCards['origin']['mandates'][number]
      | ActionCards['origin']['proposals'][number],
  ) => (
    <div className="gap-space-2 flex min-w-0 flex-wrap items-center">
      {m.group.logo.icon ? (
        <Image src={m.group.logo.icon} alt="" width={32} height={32} />
      ) : (
        <span className="flex h-8 max-w-32 shrink-0 items-center" aria-hidden>
          <Image
            src={m.group.logo.light}
            alt=""
            width={128}
            height={32}
            className="h-8 w-auto max-w-32 object-contain [[data-theme=dark]_&]:hidden"
          />
          <Image
            src={m.group.logo.dark}
            alt=""
            width={128}
            height={32}
            className="hidden h-8 w-auto max-w-32 object-contain [[data-theme=dark]_&]:block"
          />
        </span>
      )}
      <Link
        href={`${mobileDestinations.mbos}?group=${encodeURIComponent(m.group.slug)}`}
      >
        {m.group.name}
      </Link>
      <span
        className="type-caption text-text-secondary"
        lang="und"
        translate="no"
      >
        {m.cycle.label}
      </span>
    </div>
  );
  return (
    <ActionCard title={t('origin')}>
      {entity && <AttributedEntityLine label="entity" attribution={entity} />}
      {origin.proposals.length === 0 && origin.mandates.length === 0 ? (
        <>
          <p className="type-body-strong">{t('noOrigin')}</p>
          <p className="type-body-small text-text-secondary">
            {t('noOriginExplanation')}
          </p>
        </>
      ) : (
        <>
          {origin.proposals.map((p) => (
            <div
              key={`${p.group.slug}/${p.cycle.slug}/${p.id}`}
              className="gap-space-4 flex min-w-0 flex-col"
            >
              {group(p)}
              <p className="type-caption-strong">{t('carries')}</p>
              <Link
                href={`${mobileDestinations.offChain}/${encodeURIComponent(p.id)}`}
              >
                <span lang="und" translate="no">
                  {p.title}
                </span>
              </Link>
              <div className="border-border-subtle gap-space-2 pt-space-4 flex min-w-0 flex-col border-t">
                <h3 className="type-title-sm">{t('decision')}</h3>
                <p className="type-body-small" lang="und" translate="no">
                  {p.decision.mechanism.title}
                  {': '}
                  {decisionText(p)}
                </p>
                <p className="type-body-small text-text-secondary">
                  {t('decisionSeparation', { group: p.group.name })}
                </p>
              </div>
            </div>
          ))}
          {origin.mandates.map((m) => {
            const lump = m.group.fundingModel === 'lump-sum';
            return (
              <div
                key={`${m.group.slug}/${m.cycle.slug}`}
                className="gap-space-4 flex min-w-0 flex-col"
              >
                {group(m)}
                <div>
                  <Badge kind="neutral">{t('mandate')}</Badge>
                </div>
                <p className="type-body-small">
                  {t(lump ? 'lumpSentence' : 'mandateSentence', {
                    group: m.group.name,
                    cycle: m.cycle.label,
                  })}
                </p>
                {m.fundedProposalCount === null ? (
                  <>
                    {lump && (
                      <>
                        <h3 className="type-title-sm">{t('planned')}</h3>
                        <p className="type-body-small text-text-secondary">
                          {t('plannedUnavailable')}
                        </p>
                      </>
                    )}
                    <p className="type-body-small">
                      {t(lump ? 'awardsUnpublished' : 'proposalsUnpublished', {
                        group: m.group.name,
                      })}
                    </p>
                  </>
                ) : (
                  <>
                    <h3 className="type-title-sm">
                      {t(lump ? 'awards' : 'proposals', {
                        count: m.fundedProposalCount,
                      })}
                    </h3>
                    {m.fundedProposalCount > 0 && (
                      <>
                        <ul className="gap-space-4 flex min-w-0 flex-col">
                          {m.fundedProposals.map((p) => (
                            <li
                              key={p.id}
                              className="gap-space-2 flex min-w-0 flex-col"
                            >
                              <Link
                                href={`${mobileDestinations.offChain}/${encodeURIComponent(p.id)}`}
                              >
                                <span lang="und" translate="no">
                                  {p.title}
                                </span>
                              </Link>
                              <SourceFigure
                                figure={p.awarded}
                                metric={t('awarded')}
                                groupName={m.group.name}
                              />
                            </li>
                          ))}
                        </ul>
                        <Link
                          href={`${mobileDestinations.offChain}?group=${encodeURIComponent(m.group.slug)}&cycle=${encodeURIComponent(m.cycle.slug)}`}
                        >
                          {t(lump ? 'allAwards' : 'allProposals', {
                            count: m.fundedProposalCount,
                          })}
                        </Link>
                      </>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </>
      )}
    </ActionCard>
  );
}
