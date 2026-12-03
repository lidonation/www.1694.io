'use client';
import type {
  CycleProposal,
  ProposalFigure,
} from '@/services/requests/getActionsProposals';
import { GovernanceLinks, ExplorerLink } from '@/components/ui/ExternalLink';

function Figure({ label, figure }: { label: string; figure: ProposalFigure }) {
  return (
    <div>
      <dt className="type-label text-text-secondary">{label}</dt>
      <dd className="type-body">
        {'value' in figure ? (
          <>
            <span>
              {figure.value.toLocaleString()} ADA · {figure.availability}
            </span>
            <span className="type-body-small text-text-secondary block">
              {figure.source.name} · read {figure.source.readAt} · {figure.mark}
            </span>
            <span className="type-body-small text-text-secondary block">
              {figure.note}
            </span>
          </>
        ) : (
          <span title={figure.reason}>{figure.availability}</span>
        )}
      </dd>
    </div>
  );
}
export function CycleProposalCard({ proposal }: { proposal: CycleProposal }) {
  return (
    <article className="border-border-subtle bg-surface-raised rounded-medium gap-space-4 p-space-5 flex min-w-0 flex-col border wrap-anywhere">
      <p
        className="type-label text-text-secondary"
        title={proposal.status.note}
      >
        {proposal.status.label} · {proposal.status.mark}
      </p>
      <h3 className="type-title-sm">{proposal.title}</h3>
      <p className="type-body-small">
        Vendor: {proposal.vendor?.value ?? 'not imported'}
      </p>
      {proposal.action ? (
        <div className="type-body-small gap-space-1 flex flex-col">
          <GovernanceLinks
            id={proposal.action.id}
            single
            label={`On chain · ${proposal.action.type} · ${proposal.action.status}`}
          />
          <p>
            {proposal.action.shortId} · DRep yes:{' '}
            {proposal.action.drepYesShare === null
              ? 'not imported'
              : `${proposal.action.drepYesShare}%`}
          </p>
        </div>
      ) : (
        <p className="type-body-small">
          {proposal.kind === 'award'
            ? 'No governance action of its own; paid through the group’s distribution.'
            : 'Not on chain'}
        </p>
      )}
      {proposal.recipientAddress && (
        <p className="type-body-small">
          Recipient: {proposal.recipientAddress}
        </p>
      )}
      {proposal.distributionTransaction && (
        <ExplorerLink
          kind="transaction"
          id={proposal.distributionTransaction}
          label="Distribution transaction"
        />
      )}
      <dl className="gap-space-3 flex flex-col">
        <Figure label="Requested" figure={proposal.requested} />
        <Figure label="Awarded" figure={proposal.awarded} />
        <Figure label="Paid" figure={proposal.paid} />
      </dl>
    </article>
  );
}
