import { cache } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/constants/locales';
import type { ActionFrameLabels } from '@/components/governance/GovernanceActionFrame';
import {
  getGovernanceAction,
  getGovernanceActionVotes,
} from '@/services/requests/governanceActions';
import type { GovernanceActionFrameRecord } from '@/services/requests/governanceActions.contract';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import { canonicalGovernanceActionId } from './governanceActionId';
import {
  actionVoterBodies,
  votesCast,
  type GovernanceActionVoters,
  type RationaleVote,
  type RationalesRead,
  type WhoVotedRead,
} from './actionVoters';
import {
  parseActionVotesParams,
  type ActionVotesState,
} from './governanceActionParams';
import { governanceActionPath } from './governanceActionRoute';
import { publicOrigin } from './publicMetadata';

export const readActionFrame = cache(getGovernanceAction);

/** Canonical path segment for metadata; malformed input stays encoded. */
export function actionPathSegment(id: string): string {
  return `/${canonicalGovernanceActionId(id) ?? encodeURIComponent(id)}`;
}

/**
 * The frame record for an action route: 404 for a malformed or missing ID,
 * a permanent redirect from any alias to the CIP-129 address (keeping
 * `suffix`), and null when the service is unavailable (rendered as 503).
 */
export async function loadActionFrame(
  locale: Locale,
  id: string,
  suffix: '' | '/votes' = '',
): Promise<GovernanceActionFrameRecord | null> {
  const canonical = canonicalGovernanceActionId(id);
  if (!canonical) notFound();
  if (canonical !== id)
    permanentRedirect(
      `/${locale}${governanceActionPath}/${canonical}${suffix}`,
    );
  const action = await readActionFrame(canonical);
  if (action.kind === 'not-found') notFound();
  return action.kind === 'ok' ? action.data : null;
}

export async function actionFrameLabels(
  locale: Locale,
): Promise<ActionFrameLabels> {
  const t = await getTranslations({ locale });
  return {
    home: t('shell.home'),
    proposals: t('shell.proposals'),
    onChain: t('shell.onChain'),
    action: t('governanceActionRoutes.actionTitle'),
    votes: t('governanceActionRoutes.votesBreadcrumb'),
  };
}

export function defaultActionBody(
  record: GovernanceActionFrameRecord,
): ActionVotesState['body'] {
  return actionVoterBodies(record.votes)[0] ?? 'dreps';
}

export function actionFrameMetadata(
  locale: Locale,
  title: string,
  suffix = '',
  query = '',
): Metadata {
  return {
    title,
    robots: { index: false, follow: true },
    alternates: {
      canonical: `${publicOrigin()}/${locale}${governanceActionPath}${suffix}${query ? `?${query}` : ''}`,
    },
  };
}

const RECENT_VOTES_PAGE_SIZE = 50;
const RATIONALE_PAGE_SIZE = 100;
/** Ten 100-row pages: every DRep vote on all but the busiest actions. */
const RATIONALE_MAX_PAGES = 10;

/** DRep votes with a rationale, oldest first: the order they were submitted. */
export async function loadDRepRationales(id: string): Promise<RationalesRead> {
  const state = parseActionVotesParams({ sort: 'oldest' }, 'dreps').state;
  const readPage = (page: number) =>
    getGovernanceActionVotes(
      id,
      { ...state, page },
      { pageSize: RATIONALE_PAGE_SIZE },
    );
  const first = await readPage(1);
  if (first.kind !== 'ok') return { kind: 'unavailable' };
  const totalPages = first.data.meta.totalPages;
  const last = Math.min(totalPages, RATIONALE_MAX_PAGES);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, last - 1) }, (_, i) => readPage(i + 2)),
  );
  const items = [...first.data.items];
  for (const page of rest) {
    if (page.kind !== 'ok') return { kind: 'unavailable' };
    items.push(...page.data.items);
  }
  const seen = new Set<string>();
  const rows = items.filter((row): row is RationaleVote => {
    if (!row.rationale || row.vote === null || seen.has(row.voterId))
      return false;
    seen.add(row.voterId);
    return true;
  });
  return { kind: 'ok', rows, truncated: totalPages > last };
}

/** The Who voted card: the latest votes cast by each eligible body. */
export async function loadWhoVoted(
  record: Pick<GovernanceActionDetailRecord, 'id'> & {
    votes: Pick<
      GovernanceActionDetailRecord['votes'],
      'votingBodies' | 'bootstrapPhase' | 'tallyState'
    >;
  },
): Promise<WhoVotedRead> {
  if (record.votes.tallyState === 'unavailable') return { kind: 'unavailable' };
  const bodies = actionVoterBodies(record.votes);
  const rationales = bodies.includes('dreps')
    ? loadDRepRationales(record.id)
    : Promise.resolve(null);
  const reads = await Promise.all(
    bodies.map((body) =>
      getGovernanceActionVotes(
        record.id,
        parseActionVotesParams({ sort: 'newest' }, body).state,
        { pageSize: RECENT_VOTES_PAGE_SIZE },
      ),
    ),
  );
  const voters: GovernanceActionVoters[] = [];
  for (const [index, read] of reads.entries()) {
    if (read.kind !== 'ok') return { kind: 'unavailable' };
    const body = bodies[index];
    const counts = read.data.counts[body];
    voters.push({
      body,
      cast: counts ? votesCast(counts) : null,
      // The full committee page also includes seats that did not vote.
      rows: read.data.items.filter(({ vote }) => vote !== null),
    });
  }
  return { kind: 'ok', bodies: voters, rationales: await rationales };
}
