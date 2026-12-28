'use client';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AdaAmount, DateValue } from '@/components/formatting/Values';
import { ActionId } from '@/components/governance/ActionId';
import { GovernanceTallyRows } from '@/components/governance/GovernanceTallyRows';
import { Badge } from '@/components/ui/Badge';
import { ExplorerLink, GovernanceLinks } from '@/components/ui/ExternalLink';
import { Link } from '@/components/ui/Link';
import { canonicalActionId } from '@/lib/external/urls';
import { httpsDestination } from '@/lib/userMarkdown';
import { referenceType, referenceStatusLabel } from '@/lib/governanceReference';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import type { ProposalRecord } from '@/lib/proposalDetail';
import { BUILDER_DAO_GROUP } from '@/lib/fundingGroups';
import {
  milestonesStartOpen,
  readingProblem,
  trackingProblem,
} from '@/lib/treasuryTracking';
import {
  adaLovelace,
  distributionParts,
  proposalOnchainSections,
  type onchainSections,
  type ProposalContract,
  type ProposalFigure,
} from '@/lib/proposalOnchain';
import { ProposalAwardRounds } from './ProposalAwardRounds';
import { FigureStub } from './FigureStub';
import { FigureBySource } from './FigureBySource';
import { BudgetBar } from './BudgetBar';
import {
  NotAvailable,
  TrackedProject,
  TrackingReading,
  TrackingUnavailable,
  WholeContracts,
} from './TreasuryTracking';
import { useOnchainTranslations } from './useOnchainTranslations';
import { useTrackingTranslations } from './useTrackingTranslations';

export function ProposalFact({
  label,
  figure,
}: {
  label: string;
  figure?: ProposalFigure;
}) {
  return figure && 'value' in figure ? (
    <AdaAmount value={figure.value} context="signing" />
  ) : (
    <FigureStub
      metric={label}
      state={
        figure?.availability === 'not published'
          ? 'not-published'
          : 'not-imported'
      }
    />
  );
}

export function ProposalActionLink({ record }: { record: ProposalRecord }) {
  const t = useOnchainTranslations();
  const action = record.onchain?.action ?? record.onchain?.lumpSumAction;
  if (action?.availability !== 'imported') return null;
  const { id, txHash, certIndex } = action.action;
  return (
    <GovernanceLinks
      id={{ id, txHash, index: certIndex }}
      single
      label={t('viewAction')}
    />
  );
}

export function ProposalOnchain({ record }: { record: ProposalRecord }) {
  const t = useOnchainTranslations();
  const labels = useTranslations('governanceReference');
  const tracking = useTrackingTranslations();
  const chain = record.onchain;
  const reference = chain?.action ?? chain?.lumpSumAction;
  const action =
    reference?.availability === 'imported' ? reference.action : undefined;
  const withdrawal =
    referenceType(action?.governanceType) === 'treasury_withdrawals';
  const tally = action
    ? {
        ...action,
        votingBodies: action.votingBodies?.filter(
          (body) => !withdrawal || body !== 'spo',
        ),
      }
    : undefined;
  const missing = () => (
    <p className="type-body-small text-text-secondary">{t('unavailable')}</p>
  );
  const sections = proposalOnchainSections(record);
  const section = (
    key: (typeof onchainSections)[number],
    children: ReactNode,
  ) =>
    sections.includes(key) && (
      <section
        id={key}
        className="bg-surface-raised border-border-subtle rounded-large p-space-5 space-y-space-4 min-w-0 scroll-mt-24 border"
      >
        <h2 className="type-title-md">{t(key)}</h2>
        {children}
      </section>
    );
  const identity = (
    label: string,
    value: string | null | undefined,
    extra?: ReactNode,
  ) => (
    <div className="space-y-space-2 min-w-0">
      <dt className="type-label text-text-secondary">{label}</dt>
      <dd className="space-y-space-2 min-w-0">
        {value ? (
          <>
            <ActionId
              id={value}
              displayId={value}
              copyLabel={t('copy', { label })}
            />
            {extra}
          </>
        ) : (
          missing()
        )}
      </dd>
    </div>
  );
  const ada = (value: string | null | undefined) =>
    value === null || value === undefined ? (
      missing()
    ) : (
      <AdaAmount value={lovelaceAdaValue(value)} context="signing" />
    );
  const distribution = chain?.distribution;
  const problem = distribution && trackingProblem(distribution);
  // A whole contract that could not be read is why its return is missing too.
  const returnProblem = readingProblem(distribution?.reading) ?? problem;
  const wholeContracts = distribution?.wholeContracts ?? [];
  const startOpen = milestonesStartOpen(distribution?.contracts ?? []);
  const contractLink = ({ id, projectUrl, source }: ProposalContract) => {
    if (projectUrl && httpsDestination(projectUrl))
      return (
        <>
          <Link external href={projectUrl}>
            <span>
              {t('viewSundaeProject')}{' '}
              <span className="sr-only" translate="no">
                {id}
              </span>
            </span>
          </Link>
          <p className="type-body-small">{source.name}</p>
        </>
      );
    if (httpsDestination(source.url))
      return (
        <Link external href={source.url}>
          {source.name}
        </Link>
      );
    return <p>{source.name}</p>;
  };
  const returned = chain?.returned;
  const returnFigure =
    returned?.availability === 'not attributable' ? returned.figure : returned;
  // Only the Builder DAO publishes per-round totals; other groups' reports
  // still feed the award comparison but never fetch round summaries.
  const builderDao = record.group.slug === BUILDER_DAO_GROUP;
  const groupReports =
    builderDao || Boolean(chain?.roundReportedFigures?.length);
  const award = chain?.awarded;
  const reports = chain?.reportedFigures?.awarded;
  const figureSource = (value: ProposalFigure | undefined) =>
    value && 'value' in value && value.source
      ? {
          id: value.source.url,
          readAt: value.source.readAt,
          value: {
            kind: 'ada' as const,
            lovelace: adaLovelace(value.value),
          },
        }
      : undefined;
  const awardSource = figureSource(award);
  const reportedSource = figureSource(reports);
  const lumpSumId = () => {
    if (chain?.lumpSumAction?.availability === 'imported')
      return chain.lumpSumAction.action.id;
    if (chain?.lumpSumAction && 'id' in chain.lumpSumAction)
      return chain.lumpSumAction.id || null;
    return null;
  };
  const lifecycleDate = (
    point: { date?: string | null; epoch?: number | null } | undefined,
  ) => {
    if (point?.date && Number.isFinite(Date.parse(point.date)))
      return <DateValue value={point.date} epoch={point.epoch} />;
    if (point?.epoch !== null && point?.epoch !== undefined)
      return t('epoch', { epoch: point.epoch });
    return missing();
  };
  const renderIdentity = () => {
    if (record.kind === 'award')
      return (
        <>
          <p>{t('noAction')}</p>
          <dl className="space-y-space-4">
            {identity(
              t('recipient'),
              chain?.recipientAddress,
              chain?.recipientAddress && (
                <ExplorerLink
                  kind="stakeAddress"
                  id={chain.recipientAddress}
                  label={t('viewAddress')}
                />
              ),
            )}
            {identity(
              t('distributionTransaction'),
              chain?.distributionTransaction,
              chain?.distributionTransaction && (
                <ExplorerLink
                  kind="transaction"
                  id={chain.distributionTransaction}
                  label={t('viewTransaction')}
                />
              ),
            )}
            {identity(t('lumpSum'), lumpSumId())}
          </dl>
        </>
      );
    if (action)
      return (
        <dl className="space-y-space-4">
          {identity(
            t('actionId'),
            `${action.txHash}#${action.certIndex}`,
            <ExplorerLink
              kind="transaction"
              id={action.txHash}
              label={t('viewTransaction')}
            />,
          )}
          {identity(
            t('cip129'),
            canonicalActionId({
              id: action.id,
              txHash: action.txHash,
              index: action.certIndex,
            }),
          )}
          <div>
            <dt className="type-label text-text-secondary">
              {t('actionType')}
            </dt>
            <dd>{labels(`type.${referenceType(action.governanceType)}`)}</dd>
          </div>
          {identity(
            t('anchor'),
            action.metadata?.url,
            action.metadata?.url && httpsDestination(action.metadata.url) && (
              <Link external href={action.metadata.url}>
                {t('anchor')}
              </Link>
            ),
          )}
          {identity(t('anchorHash'), action.metadata?.hash)}
          {action.withdrawalsAvailability !== 'measured' ||
          !action.withdrawals?.length ? (
            <div>
              <dt className="type-label text-text-secondary">
                {t('recipient')}
              </dt>
              <dd>{missing()}</dd>
            </div>
          ) : (
            action.withdrawals.map((row, i) => (
              <div key={`${row.address}-${i}`}>
                <dt className="type-label text-text-secondary">
                  {t('recipient')}
                </dt>
                <dd className="space-y-space-2">
                  <ActionId
                    id={row.address}
                    displayId={row.address}
                    copyLabel={t('copy', { label: t('recipient') })}
                  />
                  <ExplorerLink
                    kind="stakeAddress"
                    id={row.address}
                    label={t('viewAddress')}
                  />
                  <p>
                    {ada(row.amountLovelace)} ·{' '}
                    {t(row.isScript ? 'script' : 'keyAddress')}
                  </p>
                </dd>
              </div>
            ))
          )}
          <div>
            <dt className="type-label text-text-secondary">{t('deposit')}</dt>
            <dd>{ada(action.depositLovelace)}</dd>
          </div>
        </dl>
      );
    return (
      <>
        {chain?.action && 'id' in chain.action && chain.action.id && (
          <dl>{identity(t('actionId'), chain.action.id)}</dl>
        )}
        {chain?.action?.availability === 'unavailable' ? (
          <p className="type-body-small text-text-secondary">
            {t('actionUnavailable')}
          </p>
        ) : (
          missing()
        )}
      </>
    );
  };
  const renderDistribution = () => {
    if (problem)
      return (
        <TrackingUnavailable
          problem={problem}
          reading={distribution?.reading}
        />
      );
    if (distribution?.mode === 'milestones')
      return (
        <p className="type-label">
          {distribution.availability === 'measured' &&
          distribution.completed !== null &&
          distribution.completed !== undefined &&
          distribution.total !== null &&
          distribution.total !== undefined
            ? t(
                record.kind === 'programme'
                  ? 'releasedMilestones'
                  : 'milestones',
                {
                  completed: distribution.completed,
                  total: distribution.total,
                },
              )
            : t('unavailable')}
        </p>
      );
    const parts = distribution?.parts;
    if (
      distribution?.mode === 'ada' &&
      distribution.availability === 'measured' &&
      parts
    )
      return (
        <>
          <BudgetBar
            amount
            parts={distributionParts
              .map((key): { key: string; label: string; value: string } => ({
                key,
                label: t(key),
                value: adaLovelace(parts[key]),
              }))
              .concat(
                'value' in distribution.noMatchedContract
                  ? [
                      {
                        key: 'unmatched',
                        label: t('unmatched'),
                        value: adaLovelace(
                          distribution.noMatchedContract.value,
                        ),
                      },
                    ]
                  : [],
              )}
          />
          {!distribution.basis &&
            !('value' in distribution.noMatchedContract) && (
              <ProposalFact
                label={t('unmatched')}
                figure={distribution.noMatchedContract}
              />
            )}
        </>
      );
    return <ProposalFact label={t('paid')} figure={chain?.paid} />;
  };
  return (
    <>
      {section(
        'fundingSteps',
        <>
          <p className="type-body-small">
            {t('stepsSource', { group: record.group.name })}
          </p>
          {chain?.steps?.length ? (
            <ol className="space-y-space-4">
              {[...chain.steps]
                .sort((a, b) => a.position - b.position)
                .map((step) => (
                  <li key={step.key} className="space-y-space-2">
                    <p className="type-label" translate="no">
                      {step.label}
                    </p>
                    <p className="type-body-small">
                      {t(step.where)} · <strong>{t(step.state)}</strong>
                    </p>
                    <p
                      className="type-body-small text-text-secondary"
                      translate="no"
                    >
                      {step.detail}
                    </p>
                  </li>
                ))}
            </ol>
          ) : (
            missing()
          )}
        </>,
      )}
      {section('onchainIdentity', renderIdentity())}
      {section(
        'governanceOutcome',
        action ? (
          <>
            <div className="gap-space-2 flex flex-wrap">
              <Badge kind="neutral">
                {labels(`type.${referenceType(action.governanceType)}`)}
              </Badge>
              <Badge kind="neutral" outlined>
                {labels(referenceStatusLabel(action.status))}
              </Badge>
            </div>
            <dl className="space-y-space-3">
              {(['submission', 'ratification', 'enactment'] as const).map(
                (key) => {
                  const point = action.lifecycle?.[key];
                  return (
                    <div key={key}>
                      <dt className="type-label">{t(key)}</dt>
                      <dd>{lifecycleDate(point)}</dd>
                    </div>
                  );
                },
              )}
            </dl>
            <GovernanceTallyRows tally={tally} stacked />
            {withdrawal && (
              <p className="type-body-small text-text-secondary">
                {t('poolsDoNotVote')}
              </p>
            )}
            {tally?.votingBodies?.map((body) => {
              const row = tally.tallies?.find((item) => item.body === body);
              return (
                <p className="type-body-small" key={body}>
                  {t(body)}:{' '}
                  {row
                    ? t('votes', {
                        yes: row.yes,
                        no: row.no,
                        abstain: row.abstain,
                      })
                    : t('unavailable')}
                </p>
              );
            })}
          </>
        ) : (
          missing()
        ),
      )}
      {section(
        'awardedDistributed',
        <>
          {renderDistribution()}
          {!problem && distribution?.reading && (
            <TrackingReading reading={distribution.reading} />
          )}
          {distribution?.contracts.map((contract) => (
            <div
              key={`${contract.instance}/${contract.id}`}
              className="space-y-space-2"
            >
              <dl>{identity(t('contract'), contract.id)}</dl>
              {contractLink(contract)}
              <TrackedProject project={contract} defaultOpen={startOpen} />
            </div>
          ))}
          {(distribution?.matched || wholeContracts.length > 0) && (
            <p className="type-body-small">{t('matched')}</p>
          )}
          <WholeContracts contracts={wholeContracts} />
          {groupReports && (
            <div className="space-y-space-4">
              <p className="type-label">{t('thisAward')}</p>
              <FigureBySource
                metric={t('thisAward')}
                groupName={record.group.name}
                groupReports
                chain={awardSource}
                reports={
                  reportedSource && reports && 'value' in reports
                    ? [
                        {
                          ...reportedSource,
                          label: reports.source?.name ?? record.group.name,
                        },
                      ]
                    : []
                }
              />
              {builderDao && (
                <ProposalAwardRounds
                  group={record.group.slug}
                  groupName={record.group.name}
                  overallReports={chain?.overallReportedFigures}
                />
              )}
            </div>
          )}
          {record.kind === 'programme' && (
            <p className="type-body-small">{t('programmePrivacy')}</p>
          )}
        </>,
      )}
      {section(
        'returnedTreasury',
        <>
          {returned?.availability === 'not attributable' && (
            <>
              <p className="type-label">{t('notAttributable')}</p>
              <p className="type-body-small">
                {t(returned.scope === 'cycle' ? 'cycleReturn' : 'groupReturn')}
              </p>
              <p className="type-body-small" translate="no">
                {returned.reason}
              </p>
            </>
          )}
          {distribution?.basis && !(returnFigure && 'value' in returnFigure) ? (
            <NotAvailable>
              {returnProblem && tracking(`problem.${returnProblem}`)}
            </NotAvailable>
          ) : (
            <ProposalFact label={t('returnedTreasury')} figure={returnFigure} />
          )}
          {returnFigure && 'scanned' in returnFigure && (
            <p className="type-body-small">
              {t('scanned', { scope: returnFigure.scanned })}
            </p>
          )}
          {returnFigure && 'value' in returnFigure && returnFigure.source && (
            <p className="type-caption text-text-secondary">
              {returnFigure.source.name} · {t('readAt')}:{' '}
              <DateValue value={returnFigure.source.readAt} hideEpoch />
            </p>
          )}
        </>,
      )}
    </>
  );
}

export function ProposalOnchainSources({ record }: { record: ProposalRecord }) {
  const t = useOnchainTranslations();
  if (record.group.slug !== BUILDER_DAO_GROUP) return null;
  const reports = record.onchain?.roundReportedFigures ?? [];
  const rows = [
    {
      label: t('sourcesRounds'),
      sources: record.sources.filter((source) =>
        /distribution|round total/i.test(source.name),
      ),
    },
    {
      label: t('sourcesGroup'),
      sources: [
        ...record.sources.filter(
          (source) =>
            /cardano builder dao|cb dao|cbdao/i.test(source.name) &&
            /website|dashboard|track record/i.test(source.name),
        ),
        ...reports.map((report) => ({
          name: report.sourceName,
          url: report.url,
          readAt: report.readAt,
        })),
      ],
    },
  ];
  return (
    <dl className="space-y-space-4">
      {rows.map((row) => (
        <div key={row.label}>
          <dt className="type-label">{row.label}</dt>
          <dd className="space-y-space-2">
            {row.sources.length
              ? [
                  ...new Map(
                    row.sources.map((source) => [source.url, source]),
                  ).values(),
                ].map((source) => (
                  <p key={source.url} className="type-body-small">
                    {httpsDestination(source.url) ? (
                      <Link inline external href={source.url}>
                        {source.name}
                      </Link>
                    ) : (
                      source.name
                    )}{' '}
                    · {t('readAt')}:{' '}
                    <DateValue value={source.readAt} hideEpoch />
                  </p>
                ))
              : t('unavailable')}
          </dd>
        </div>
      ))}
    </dl>
  );
}
