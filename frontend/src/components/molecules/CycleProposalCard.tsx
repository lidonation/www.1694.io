'use client';
import { useId, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { proposalCycleHref } from '@/lib/proposalDetail';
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
import {
  ExternalLink,
  ExplorerLink,
  GovernanceLinks,
} from '@/components/ui/ExternalLink';
import { useExternalLinks } from '@/hooks/useExternalLinks';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { Link } from '@/components/ui/Link';
import { Badge } from '@/components/ui/Badge';
import { Money } from '@/components/formatting/Money';
import { DateValue } from '@/components/formatting/Values';
import {
  adaSourceValue,
  missingFigureState,
} from '@/components/budget/figureValues';
import { FigureStub } from '@/components/budget/FigureStub';
import type { StubEntity } from '@/components/budget/figures.types';
import { isPollMechanism } from '@/lib/proposalScope';
import { referenceStatusLabel, referenceType } from '@/lib/governanceReference';
import { FigureBySource } from '@/components/budget/FigureBySource';
import { UpstreamPollSummary } from '@/components/budget/UpstreamPollSummary';
import { useProposalCardTranslations } from '@/components/budget/useProposalCardTranslations';
import {
  AgreementFigures,
  AgreementOnChain,
  AgreementState,
} from '@/components/budget/ContributorAgreement';
import {
  MemberRequestFigures,
  MemberRequestOutcome,
} from '@/components/budget/MemberRequest';
import { VendorChip } from '@/components/entities/VendorChip';
import { TrackRecordBadge } from '@/components/budget/TrackRecordCard';

export function Amount({
  label,
  figure,
  entity,
}: {
  label: string;
  figure: ProposalFigure;
  entity?: StubEntity;
}) {
  return 'value' in figure ? (
    <div>
      <dt className="type-label text-text-secondary">{label}</dt>
      <dd className="type-body">
        <Money value={figure.value} />
      </dd>
    </div>
  ) : (
    <div>
      <dt className="type-label text-text-secondary">{label}</dt>
      <dd>
        <FigureStub
          metric={label}
          entity={entity}
          destination="profile"
          state={missingFigureState(figure.availability)}
        />
      </dd>
    </div>
  );
}
function AwardFigure({
  proposal,
  context,
  entity,
}: {
  proposal: CycleProposal;
  context: ProposalCardContext;
  entity?: StubEntity;
}) {
  const t = useProposalCardTranslations();
  const report = proposal.reportedFigures?.awarded;
  if (!report || !('value' in report) || !('value' in proposal.awarded))
    return (
      <dl>
        <Amount
          label={t('awarded')}
          figure={proposal.awarded}
          entity={entity}
        />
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
        value: adaSourceValue(proposal.awarded.value),
      }}
      reports={[
        {
          id: 'group',
          label: report.source.name,
          readAt: report.source.readAt,
          value: adaSourceValue(report.value),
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
  const labels = useTranslations('governanceReference');
  const { governance } = useExternalLinks();
  const action = proposal.action;
  let content: ReactNode;
  if (action) {
    // The API sends ledger names ("TreasuryWithdrawals") and lifecycle keys.
    const type = labels(`type.${referenceType(action.type)}`);
    // The list has no closing epoch, so an open action reads "Voting open".
    const status = labels(referenceStatusLabel(action.status));
    // Existing budget snapshots report mainnet actions unless tagged otherwise.
    const handoff =
      (action.network ?? 'mainnet') === CONFIGURED_NETWORK
        ? governance(action.id, { single: true })[0]
        : undefined;
    const label = handoff?.external
      ? t('actionExternal', { type, destination: handoff.destination })
      : t('actionInternal', { type, status });
    content = (
      <>
        <span className="gap-space-2 flex min-w-0 flex-wrap items-center">
          <ChainIcon
            aria-hidden="true"
            data-chain-icon="linked"
            size={16}
            className="shrink-0"
          />
          {handoff?.external ? (
            <ExternalLink handoff={handoff} label={label} />
          ) : (
            <span>{label}</span>
          )}
          {/* The summary carries no action title, so the shared link names it unavailable. */}
          {handoff && !handoff.external && (
            <GovernanceLinks id={action.id} single />
          )}
        </span>
        <p>
          {t('actionIdentity', {
            shortId: action.shortId,
            drepShare:
              action.drepYesShare === null
                ? t('drepUnknown')
                : t('drepYes', { share: action.drepYesShare }),
          })}
        </p>
      </>
    );
  } else if (proposal.agreement) {
    content = <AgreementOnChain agreement={proposal.agreement} />;
  } else if (proposal.kind === 'award') {
    const distributionDate = proposal.distributionDate;
    content = (
      <>
        <p className="gap-space-2 flex items-start">
          <ChainIcon
            aria-hidden="true"
            data-chain-icon="linked"
            size={16}
            className="mt-space-1 shrink-0"
          />
          {t('lumpSum')}
        </p>
        <p>
          {distributionDate
            ? t.rich('distribution', {
                cycle: context.cycleLabel ?? proposal.cycle,
                date: () => <DateValue value={distributionDate} hideEpoch />,
              })
            : t('distributionUnknown')}
        </p>
        {proposal.distributionTransaction && (
          <ExplorerLink
            kind="transaction"
            id={proposal.distributionTransaction}
            label={t('distributionLink')}
          />
        )}
      </>
    );
  } else {
    content = (
      <p className="gap-space-2 flex items-center">
        <Unlink
          aria-hidden="true"
          data-chain-icon="unlinked"
          size={16}
          className="shrink-0"
        />
        {t('notOnChain')}
      </p>
    );
  }
  return (
    <div
      data-testid="onchain-line"
      className="type-body-small text-text-secondary gap-space-2 flex min-w-0 flex-col [&_a]:min-h-11"
    >
      {content}
    </div>
  );
}
function Paid({
  proposal,
  entity,
}: {
  proposal: CycleProposal;
  entity?: StubEntity;
}) {
  const t = useProposalCardTranslations();
  if ('value' in proposal.awarded && proposal.awarded.value === 0)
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
        <Amount label={t('paid')} figure={paid} entity={entity} />
        <Amount label={t('awarded')} figure={awarded} entity={entity} />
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
  const { yesShare, noShare } = poll;
  const shares =
    poll.state !== 'unavailable' &&
    !finalPending &&
    yesShare !== null &&
    noShare !== null
      ? { yes: yesShare, no: noShare }
      : null;
  const held = shares !== null;
  let responseLabel: 'notResponded' | 'respondedYes' | 'respondedNo' =
    'notResponded';
  if (poll.ownResponse === 'yes') responseLabel = 'respondedYes';
  if (poll.ownResponse === 'no') responseLabel = 'respondedNo';
  return (
    <figure
      data-testid="poll-result"
      aria-label={t('pollName')}
      className="gap-space-2 flex flex-col"
    >
      {finalPending ? <p>{t('pending')}</p> : null}
      {shares ? (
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
              width={shares.yes}
              height="4"
              className="fill-action-primary"
            />
            <rect
              x={shares.yes}
              y="0"
              width={shares.no}
              height="4"
              className="fill-text-secondary"
            />
          </svg>
          <p className="gap-space-3 flex flex-wrap justify-between">
            <span>{t('yes', { share: shares.yes })}</span>
            <span>{t('no', { share: shares.no })}</span>
          </p>
        </>
      ) : null}
      {!finalPending && !held && <p>{t('pollUnavailable')}</p>}
      <figcaption className="type-body-small text-text-secondary gap-space-1 flex flex-col">
        <span>{t('responses', { count: poll.responses })}</span>
        {held && <span>{t('knownPower')}</span>}
        {context.cycleState === 'open' && poll.state === 'live' && (
          <span>{t('pollOpen')}</span>
        )}
        {poll.ownResponse !== undefined && !finalPending && (
          <span>{t(responseLabel)}</span>
        )}
      </figcaption>
    </figure>
  );
}
function AwardBody({
  proposal,
  context,
  entity,
}: {
  proposal: CycleProposal;
  context: ProposalCardContext;
  entity?: StubEntity;
}) {
  const t = useProposalCardTranslations();
  const address = proposal.recipientAddress;
  const shortAddress =
    address && address.length > 28
      ? `${address.slice(0, 14)}…${address.slice(-8)}`
      : address;
  const recipientName = proposal.recipientName ? (
    <p>{proposal.recipientName}</p>
  ) : (
    <FigureStub metric={t('recipientName')} state="not-imported" />
  );
  // A member request names its organisation in the card header.
  const named = Boolean(proposal.memberRequest && proposal.vendor);
  return (
    <>
      {address && (
        <p className="type-body-small" title={address}>
          {t('recipientAddress', { address: shortAddress })}
        </p>
      )}
      {!named && recipientName}
      <AwardFigure proposal={proposal} context={context} entity={entity} />
    </>
  );
}
export function CycleProposalCard({
  proposal,
  context,
  poll,
  entity,
}: {
  proposal: CycleProposal;
  context: ProposalCardContext;
  poll?: CardPoll;
  entity?: StubEntity;
}) {
  const t = useProposalCardTranslations();
  const titleId = useId();
  const href = proposalCycleHref(proposal.id, proposal.group, proposal.cycle);
  const { vendor, entity: vendorEntity } = proposal;
  return (
    <article
      aria-labelledby={titleId}
      data-proposal-card
      className="border-border-subtle bg-surface-raised rounded-medium gap-space-4 p-space-5 focus-within:outline-focus-ring relative flex h-full min-w-0 flex-col border wrap-anywhere focus-within:outline-2 focus-within:outline-offset-2 [&_a]:relative [&_a]:z-10 [&_button]:relative [&_button]:z-10"
    >
      <header className="gap-space-3 flex min-w-0 flex-col">
        <div title={proposal.status.note}>
          {proposal.memberRequest ? (
            <MemberRequestOutcome request={proposal.memberRequest} />
          ) : proposal.agreement ? (
            <AgreementState agreement={proposal.agreement} />
          ) : (
            <Badge kind="neutral" outlined>
              {proposal.upstream?.withdrawn
                ? t('withdrawn')
                : proposal.status.label}
            </Badge>
          )}
        </div>
        <h3 id={titleId} className="type-title-sm line-clamp-2">
          {proposal.title}
        </h3>
        {vendor && (
          <p className="type-body-small text-text-secondary">
            {t.rich('vendor', {
              vendor: () =>
                vendorEntity ? (
                  <VendorChip name={vendor.value} entity={vendorEntity} />
                ) : (
                  vendor.value
                ),
            })}
          </p>
        )}
        {proposal.trackRecord && (
          <TrackRecordBadge trackRecord={proposal.trackRecord} />
        )}
      </header>
      <OnChainLine proposal={proposal} context={context} />
      {proposal.upstream && (
        <p className="type-body-small text-text-secondary">
          {t(
            proposal.upstream.ekklesiaId ? 'ekklesiaSource' : 'intersectSource',
          )}
        </p>
      )}
      {proposal.upstreamPoll && (
        <UpstreamPollSummary poll={proposal.upstreamPoll} />
      )}
      {proposal.memberRequest && (
        <MemberRequestFigures request={proposal.memberRequest} />
      )}
      {proposal.agreement ? (
        <AgreementFigures agreement={proposal.agreement} />
      ) : proposal.kind === 'award' ? (
        <AwardBody proposal={proposal} context={context} entity={entity} />
      ) : proposal.memberRequest ? null : (
        <>
          <dl>
            <Amount
              label={t('requested')}
              figure={proposal.requested}
              entity={entity}
            />
          </dl>
          <Paid proposal={proposal} entity={entity} />
        </>
      )}
      {isPollMechanism(context.mechanism) &&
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
