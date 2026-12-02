'use client';
import { useId } from 'react';
import { Link as ChainIcon, Unlink } from 'lucide-react';
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from '@ui-sdk/react/progress';
import type {
  CycleProposal,
  ProposalFigure,
  ProposalCardContext,
  CardPoll,
} from '@/services/requests/getActionsProposals';
import { ExternalLink, ExplorerLink } from '@/components/ui/ExternalLink';
import { useExternalLinks } from '@/hooks/useExternalLinks';
import { Link } from '@/components/ui/Link';
import { Badge } from '@/components/ui/Badge';
import { AdaAmount, DateValue } from '@/components/formatting/Values';
import { FigureStub } from '@/components/budget/FigureStub';
import { FigureBySource } from '@/components/budget/FigureBySource';
import { useProposalCardTranslations } from '@/components/budget/useProposalCardTranslations';

function Amount({ label, figure }: { label: string; figure: ProposalFigure }) {
  return 'value' in figure ? (
    <div>
      <dt className="type-label text-text-secondary">{label}</dt>
      <dd className="type-body">
        <AdaAmount value={figure.value} />
      </dd>
    </div>
  ) : (
    <div>
      <dt className="type-label text-text-secondary">{label}</dt>
      <dd>
        <FigureStub
          metric={label}
          state={
            figure.availability === 'not published'
              ? 'not-published'
              : 'not-imported'
          }
        />
      </dd>
    </div>
  );
}
function lovelace(value: number) {
  // The list API is numeric ADA; stringify before scaling to avoid binary multiplication drift.
  return value
    .toLocaleString('en-US', {
      useGrouping: false,
      minimumFractionDigits: 6,
      maximumFractionDigits: 6,
    })
    .replace('.', '')
    .replace(/^0+(?=\d)/, '');
}
function AwardFigure({
  proposal,
  context,
}: {
  proposal: CycleProposal;
  context: ProposalCardContext;
}) {
  const t = useProposalCardTranslations();
  const report = proposal.reportedFigures?.awarded;
  if (!report || !('value' in report) || !('value' in proposal.awarded))
    return (
      <dl>
        <Amount label={t('awarded')} figure={proposal.awarded} />
      </dl>
    );
  return (
    <FigureBySource
      metric={t('awarded')}
      groupName={context.groupName}
      groupReports
      chain={{
        id: 'chain',
        readAt: proposal.awarded.source.readAt,
        value: { kind: 'ada', lovelace: lovelace(proposal.awarded.value) },
      }}
      reports={[
        {
          id: 'group',
          label: report.source.name,
          readAt: report.source.readAt,
          value: { kind: 'ada', lovelace: lovelace(report.value) },
        },
      ]}
    />
  );
}
function OnChainLine({
  proposal,
  context,
}: {
  proposal: CycleProposal;
  context: ProposalCardContext;
}) {
  const t = useProposalCardTranslations();
  const { governance } = useExternalLinks();
  const action = proposal.action;
  const handoff = action ? governance(action.id, { single: true })[0] : null;
  const line = action ? `${t('onChain')} · ${action.type}` : '';
  return (
    <div
      data-testid="onchain-line"
      className="type-body-small text-text-secondary gap-space-2 flex min-w-0 flex-col"
    >
      {action ? (
        <>
          <span className="gap-space-2 flex items-start">
            <ChainIcon
              aria-hidden="true"
              data-chain-icon="linked"
              size={16}
              className="mt-1 shrink-0"
            />
            {handoff ? (
              <ExternalLink
                handoff={handoff}
                label={
                  handoff.external
                    ? t('actionExternal', {
                        line,
                        destination: handoff.destination,
                      })
                    : t('actionInternal', { line, status: action.status })
                }
              />
            ) : (
              <span>
                {line} · {action.status}
              </span>
            )}
          </span>
          <p>
            {action.shortId} ·{' '}
            {action.drepYesShare === null
              ? t('drepUnknown')
              : t('drepYes', { share: action.drepYesShare })}
          </p>
        </>
      ) : proposal.kind === 'award' ? (
        <>
          <p className="gap-space-2 flex items-start">
            <ChainIcon
              aria-hidden="true"
              data-chain-icon="linked"
              size={16}
              className="mt-1 shrink-0"
            />
            {t('lumpSum')}
          </p>
          <p>
            {proposal.distributionDate ? (
              <>
                {t('distribution', {
                  cycle: context.cycleLabel ?? proposal.cycle,
                })}{' '}
                <DateValue value={proposal.distributionDate} />.
              </>
            ) : (
              t('distributionUnknown')
            )}
          </p>
          {proposal.distributionTransaction && (
            <ExplorerLink
              kind="transaction"
              id={proposal.distributionTransaction}
              label={t('distributionLink')}
            />
          )}
        </>
      ) : (
        <p className="gap-space-2 flex items-center">
          <Unlink
            aria-hidden="true"
            data-chain-icon="unlinked"
            size={16}
            className="shrink-0"
          />
          {t('notOnChain')}
        </p>
      )}
    </div>
  );
}
function Paid({ proposal }: { proposal: CycleProposal }) {
  const t = useProposalCardTranslations();
  if (
    proposal.action?.status.toLowerCase().replace(/[-_]/g, ' ') ===
    'not ratified'
  )
    return <p className="type-body-small">{t('nothingAwarded')}</p>;
  const { paid, awarded } = proposal;
  const known = 'value' in paid && 'value' in awarded;
  return (
    <div className="gap-space-2 flex flex-col">
      {known && awarded.value > 0 && (
        <Progress
          aria-label={t('paidOfAwarded')}
          value={Math.min(100, (paid.value / awarded.value) * 100)}
        >
          <ProgressTrack className="bg-surface-sunken rounded-small h-2 overflow-hidden">
            <ProgressIndicator className="bg-action-primary h-full" />
          </ProgressTrack>
        </Progress>
      )}
      <dl className="gap-space-3 flex flex-wrap justify-between">
        <Amount label={t('paid')} figure={paid} />
        <Amount label={t('awarded')} figure={awarded} />
      </dl>
    </div>
  );
}
function Poll({
  poll,
  context,
}: {
  poll: CardPoll;
  context: ProposalCardContext;
}) {
  const t = useProposalCardTranslations();
  const finalPending =
    poll.state === 'pending' ||
    (context.cycleState === 'closed' && poll.state === 'live');
  const held =
    poll.state !== 'unavailable' &&
    !finalPending &&
    poll.yesShare !== null &&
    poll.noShare !== null;
  return (
    <figure
      data-testid="poll-result"
      aria-label={t('pollName')}
      className="gap-space-2 flex flex-col"
    >
      {finalPending ? (
        <p>{t('pending')}</p>
      ) : held ? (
        <>
          <svg
            viewBox="0 0 100 4"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="bg-surface-sunken rounded-small h-2 w-full overflow-hidden"
          >
            <rect
              x="0"
              y="0"
              width={poll.yesShare!}
              height="4"
              className="fill-action-primary"
            />
            <rect
              x={poll.yesShare!}
              y="0"
              width={poll.noShare!}
              height="4"
              className="fill-text-secondary"
            />
          </svg>
          <p className="gap-space-3 flex flex-wrap justify-between">
            <span>{t('yes', { share: poll.yesShare! })}</span>
            <span>{t('no', { share: poll.noShare! })}</span>
          </p>
        </>
      ) : (
        <p>{t('pollUnavailable')}</p>
      )}
      <figcaption className="type-body-small text-text-secondary gap-space-1 flex flex-col">
        <span>{t('responses', { count: poll.responses })}</span>
        {held && <span>{t('knownPower')}</span>}
        {context.cycleState === 'open' && poll.state === 'live' && (
          <span>{t('pollOpen')}</span>
        )}
        {poll.ownResponse !== undefined && !finalPending && (
          <span>
            {t(
              poll.ownResponse === null
                ? 'notResponded'
                : poll.ownResponse === 'yes'
                  ? 'respondedYes'
                  : 'respondedNo',
            )}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
export function CycleProposalCard({
  proposal,
  context,
  poll,
}: {
  proposal: CycleProposal;
  context: ProposalCardContext;
  poll?: CardPoll;
}) {
  const t = useProposalCardTranslations();
  const titleId = useId();
  const address = proposal.recipientAddress;
  const href = `/cardano-governance-proposals/${encodeURIComponent(proposal.id)}?${new URLSearchParams({ group: proposal.group, cycle: proposal.cycle })}`;
  return (
    <article
      aria-labelledby={titleId}
      data-proposal-card
      className="border-border-subtle bg-surface-raised rounded-medium gap-space-4 p-space-5 focus-within:outline-focus-ring relative flex h-full min-w-0 flex-col border wrap-anywhere focus-within:outline-2 focus-within:outline-offset-2 [&_a]:relative [&_a]:z-10 [&_button]:relative [&_button]:z-10"
    >
      <header className="gap-space-3 flex min-w-0 flex-col">
        <div title={proposal.status.note}>
          <Badge kind="neutral" outlined>
            {proposal.status.label}
          </Badge>
        </div>
        <h3 id={titleId} className="type-title-sm line-clamp-2">
          {proposal.title}
        </h3>
        {proposal.vendor && (
          <p className="type-body-small text-text-secondary">
            {t('vendor', { vendor: proposal.vendor.value })}
          </p>
        )}
      </header>
      <OnChainLine proposal={proposal} context={context} />
      {proposal.kind === 'award' ? (
        <>
          {address && (
            <p className="type-body-small" title={address}>
              {t('recipient')}:{' '}
              <span>
                {address.length > 28
                  ? `${address.slice(0, 14)}…${address.slice(-8)}`
                  : address}
              </span>
            </p>
          )}
          {proposal.recipientName ? (
            <p>{proposal.recipientName}</p>
          ) : (
            <FigureStub metric={t('recipientName')} state="not-imported" />
          )}
          <AwardFigure proposal={proposal} context={context} />
        </>
      ) : (
        <>
          <dl>
            <Amount label={t('requested')} figure={proposal.requested} />
          </dl>
          <Paid proposal={proposal} />
        </>
      )}
      {context.mechanism === 'drep-poll' &&
        proposal.kind === 'proposal' &&
        poll && <Poll poll={poll} context={context} />}
      <footer className="mt-auto [&>a]:static! [&>a]:min-h-11 [&>a]:after:absolute [&>a]:after:inset-0">
        <Link
          href={href}
          aria-label={t('proposalLinkName', { title: proposal.title })}
          arrow
        >
          {t('viewProposal')}
        </Link>
      </footer>
    </article>
  );
}
