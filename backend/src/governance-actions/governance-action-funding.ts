import { ServiceUnavailableException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { ActionTracking } from '../treasury-matches/action-tracking.reader';
import {
  proposalListSchema,
  type ProposalListRow,
} from 'src/actions-proposals/proposal-list.contract';
import { contractProgress } from 'src/actions-proposals/proposal-record.service';
import type { FundingGroup } from 'src/funding-groups/funding-groups.schema';
import { MAINNET_NET_CHANGE_LIMIT } from 'src/analytics/net-change-limit';
import type {
  ActionOrigin,
  ActionTreasury,
} from './governance-action-record.types';
import type { IndexedAction } from './governance-action-record.sql';

const unpublished = (reason: string) => ({
  availability: 'not published' as const,
  reason,
});

function published<
  T extends { availability: 'measured' | 'reported' | 'not attributable' },
>(
  figure:
    | T
    | { availability: 'not imported' | 'not published'; reason: string }
    | undefined,
  fallback: string,
): T | ReturnType<typeof unpublished> {
  if (!figure) return unpublished(fallback);
  if (
    figure.availability === 'measured' ||
    figure.availability === 'reported' ||
    figure.availability === 'not attributable'
  )
    return figure;
  return unpublished('reason' in figure ? figure.reason : fallback);
}

const summary = ({ id, title, kind, awarded }: ProposalListRow) => ({
  id,
  title,
  kind,
  awarded: published(awarded, 'No award figure is published.'),
});

interface CycleLink {
  group_slug: string;
  cycle_slug: string;
  name: string;
  funding_model: FundingGroup['fundingModel'];
  logo: FundingGroup['logo'];
  mechanism: FundingGroup['mechanism'];
  label: string;
  mandate_action_id: string | null;
  proposal_list: unknown;
}

export async function readActionFunding(
  db: Pick<DataSource, 'query'>,
  actionRef: string,
) {
  const links = await db.query<CycleLink[]>(
    `SELECT g.slug AS group_slug,c.slug AS cycle_slug,
    g.record->>'name' AS name,g.record->>'fundingModel' AS funding_model,g.record->'logo' AS logo,
    g.record->'mechanism' AS mechanism,c.record->>'label' AS label,
    c.record->>'mandateActionId' AS mandate_action_id,c.record->'proposalList' AS proposal_list
    FROM funding_cycle_actions a JOIN funding_cycles c ON c.group_slug=a.group_slug AND c.slug=a.cycle_slug
    JOIN funding_groups g ON g.slug=c.group_slug WHERE a.action_id=$1 ORDER BY g.position,c.position`,
    [actionRef],
  );
  const mandates: ActionOrigin['mandates'] = [];
  const carried: Array<{ row: ProposalListRow; link: CycleLink }> = [];
  for (const link of links) {
    let rows: ProposalListRow[] | null = null;
    if (link.proposal_list !== null) {
      const parsed = proposalListSchema.safeParse(link.proposal_list);
      if (!parsed.success)
        throw new ServiceUnavailableException(
          'The cycle proposal snapshot is invalid.',
        );
      rows = parsed.data.rows;
    }
    if (link.mandate_action_id === actionRef) {
      const funded = rows?.filter(
        (r) =>
          (r.kind === 'award' && r.distributionTransaction !== null) ||
          ('value' in r.awarded && r.awarded.value > 0),
      );
      mandates.push({
        ...cycleIdentity(link),
        fundedProposalCount: funded?.length ?? null,
        fundedProposals: funded?.slice(0, 4).map(summary) ?? [],
      });
    }
    for (const row of rows ?? []) {
      if (row.action?.id === actionRef) carried.push({ row, link });
    }
  }
  const pollProposals = carried.filter(
    ({ link }) => link.mechanism.kind === 'drep-poll',
  );
  // A final result is evidence for this exact proposal and cycle. Never borrow another cycle's poll.
  const results =
    pollProposals.length === 0
      ? []
      : await db.query<
          Array<{
            group_slug: string;
            cycle_slug: string;
            proposal_id: string;
            yes_share: string | null;
            no_share: string | null;
            captured_at: Date;
          }>
        >(
          `SELECT c.group_slug,c.cycle_slug,r.proposal_id,c.captured_at,
    r.result #>> '{yes,sharePercent}' AS yes_share, r.result #>> '{no,sharePercent}' AS no_share
    FROM budget_poll_result r JOIN budget_cycle_snapshot s ON s.id=r.snapshot_id
    JOIN budget_cycle_close c ON c.id=s.id WHERE r.proposal_id=ANY($1::text[])`,
          [[...new Set(pollProposals.map(({ row }) => row.id))]],
        );
  const proposals = carried.map(({ row, link }) => {
    const polls =
      link.mechanism.kind === 'drep-poll'
        ? results.filter(
            (r) =>
              r.proposal_id === row.id &&
              r.group_slug === link.group_slug &&
              r.cycle_slug === link.cycle_slug,
          )
        : [];
    return {
      ...cycleIdentity(link),
      ...summary(row),
      decision: {
        mechanism: link.mechanism,
        finalTally:
          polls.length === 1
            ? {
                yesSharePercent: polls[0].yes_share,
                noSharePercent: polls[0].no_share,
                capturedAt: polls[0].captured_at.toISOString(),
              }
            : null,
        reportedPoll: row.poll,
      },
    };
  });
  const origin: ActionOrigin = {
    kind: mandates.length || proposals.length ? 'linked' : 'none',
    proposals,
    mandates,
  };
  return { origin, proposals: carried.map(({ row }) => row) };
}

function cycleIdentity(link: CycleLink) {
  const { light, dark, icon } = link.logo;
  return {
    group: {
      slug: link.group_slug,
      name: link.name,
      fundingModel: link.funding_model,
      logo: { light, dark, icon },
    },
    cycle: { slug: link.cycle_slug, label: link.label },
  };
}

/** This action's share of the curated Net Change Limit whose period contains its enactment. */
export function netChangeLimitShare(
  action: Pick<IndexedAction, 'enacted_epoch' | 'withdrawal_total_lovelace'>,
  network: string | undefined,
): ActionTreasury['netChangeLimit'] {
  const limit = MAINNET_NET_CHANGE_LIMIT;
  const total = action.withdrawal_total_lovelace;
  const epoch = action.enacted_epoch;
  if (
    network !== 'mainnet' ||
    total === null ||
    !/^\d+$/.test(total) ||
    epoch === null ||
    epoch < limit.firstEpoch ||
    epoch > limit.lastEpoch
  )
    return null;
  const limitLovelace = BigInt(limit.amount);
  // Tenths of a percent, rounded half up, without losing lovelace precision.
  const tenths = (BigInt(total) * 1000n + limitLovelace / 2n) / limitLovelace;
  return {
    amountLovelace: limit.amount,
    firstEpoch: limit.firstEpoch,
    lastEpoch: limit.lastEpoch,
    url: limit.url,
    sharePercent: Number(tenths) / 10,
  };
}

export function actionTreasury(
  action: IndexedAction,
  proposals: ProposalListRow[],
  network?: string,
  tracking: ActionTracking | null = null,
): ActionTreasury | null {
  if (action.type !== 'treasury-withdrawal') return null;
  const paidTo = {
    withdrawals: action.withdrawals,
    withdrawalsAvailability:
      action.facts_version > 0
        ? ('measured' as const)
        : ('not published' as const),
  };
  if (action.status !== 'enacted')
    return {
      ...paidTo,
      awarded: { availability: 'measured', amountLovelace: '0' },
      distributed: null,
      returned: null,
      distribution: null,
      tracking: null,
      netChangeLimit: null,
    };
  const total = action.withdrawal_total_lovelace;
  // Proposal-level financial figures must be attributable to this action without double counting.
  const row = proposals.length === 1 ? proposals[0] : undefined;
  const detail = row?.detail;
  const progress =
    detail && contractProgress(detail.contracts, detail.adaParts);
  const unavailableReason =
    proposals.length > 1
      ? 'This action carries multiple proposals without a published action-level total.'
      : 'No action-level figure is published.';
  const paid = row?.paid;
  let distributed = published(paid, unavailableReason);
  if (progress?.mode === 'milestones')
    distributed = unpublished(
      'The contract pays in a non-ADA asset; use milestone progress.',
    );
  else if (paid && 'value' in paid && paid.value === 0)
    distributed = unpublished(
      'No action-level distribution is verified on chain.',
    );
  const returned = detail?.returned;
  return {
    ...paidTo,
    awarded:
      total === null
        ? unpublished('The enacted withdrawal total has not been indexed.')
        : { availability: 'measured', amountLovelace: total },
    distributed,
    returned:
      returned &&
      'value' in returned &&
      returned.value === 0 &&
      (returned.availability !== 'measured' || returned.mark !== 'verified')
        ? unpublished('No action-level zero return has been verified on chain.')
        : published(returned, unavailableReason),
    distribution:
      progress && detail
        ? {
            ...progress,
            noMatchedContract: published(
              detail.noMatchedContract,
              'No unmatched amount is published.',
            ),
          }
        : null,
    tracking,
    netChangeLimit: netChangeLimitShare(action, network),
  };
}
