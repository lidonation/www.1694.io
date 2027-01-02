import { profileLookupId } from '@/lib/profileRoute';
import { profileTabPath, profileTabsFor } from '@/lib/profileTabs';
import { proposalPath } from '@/lib/proposalDetail';
import { isTrackingParam } from '@/lib/publicMetadata';
import { hasReviewItems, isReviewSection } from '@/lib/reviewRoutes';

// Keep in step with production pages; bareRoutes.test.ts checks filesystem parity.
export const bareRoutePatterns = [
  '/analytics',
  '/analytics/dreps',
  '/analytics/governance-actions',
  '/analytics/voting-bodies',
  '/analytics/delegation',
  '/analytics/treasury-before-governance',
  '/cardano-governance-actions',
  '/cardano-governance-actions/[id]',
  '/cardano-governance-actions/[id]/votes',
  '/cardano-governance-actions/[id]/work',
  '/cardano-governance-surveys/[tx_hash]/[index]',
  '/governance-action-status',
  '/entity-route-status',
  '/entity-review/changes',
  '/review/[[...parts]]',
  '/entity-claims/confirm',
  '/feedback/updates',
  '/mbo-route-status',
  '/cardano-mbos-groups',
  '/cardano-mbos-groups/[slug]',
  '/cardano-treasury-funded-entities',
  '/cardano-treasury-funded-entities/[slug]',
  '/cardano-treasury-funded-entities/[slug]/body-of-work',
  '/cardano-treasury-funded-entities/[slug]/record',
  '/cardano-treasury-funded-entities/[slug]/edit',
  '/cardano-treasury-funded-entities/[slug]/wallets',
  '/cardano-treasury-funded-entities/[slug]/claim',
  '/cardano-treasury-funded-entities/[slug]/dispute',
  '/cardano-governance-pulse',
  '/cardano-governance-surveys',
  '/cardano-governance-surveys/new',
  '/cardano-governance-surveys/link',
  '/dreps',
  '/dreps/[drepid]',
  '/dreps/[drepid]/delegators',
  '/dreps/[drepid]/notes',
  '/dreps/[drepid]/notes/[noteid]',
  '/dreps/[drepid]/settings',
  '/dreps/[drepid]/timeline',
  '/dreps/[drepid]/votes',
  '/dreps/list',
  '/dreps/notes',
  '/dreps/register',
  '/dreps/workflow/notes/[noteid]/update',
  '/dreps/workflow/notes/new',
  '/dreps/workflow/profile/new',
  '/dreps/workflow/profile/success',
  '/dreps/workflow/profile/update/hosting',
  '/dreps/workflow/profile/update/step1',
  '/dreps/workflow/profile/update/step2',
  '/dreps/workflow/profile/update/step3',
  '/dreps/workflow/profile/update/step4',
  '/learn/ai-agents',
  '/learn/api',
  '/learn/cardano-governance-action-types',
  '/learn/cardano-governance-constitution',
  '/learn/cip-1694',
  '/',
  '/profile-status',
  '/proposal-detail-status',
  '/cardano-governance-proposals',
  '/cardano-governance-proposals/[id]',
  '/my-donations',
  '/saved',
  '/sitemap',
  '/survey-route-status',
  '/transactions/[hash]',
  '/roadmap',
  '/notifications/email',
  '/notifications/settings',
  '/voters/[voterId]',
  '/voters/[voterId]/impact',
  '/voter-handle-status',
  '/voting-center',
  '/voting-center/record',
  '/voting-center/vote',
  '/voting-center/connect/[provider]',
  '/voting-center/actions/[id]',
  '/voting-center/actions/[id]/rationale',
] as const;

type BareRoutePattern = (typeof bareRoutePatterns)[number];

/**
 * Bare addresses whose English page is public and indexable. Their language
 * document names that page as canonical; every other one stays noindex.
 * Detail pages belong here only when the proxy looks the record up first and
 * answers a missing one with a 404. A lookup that fails still names the page,
 * so a slow backend never hides a real one.
 */
export const indexableBareRoutes: readonly BareRoutePattern[] = [
  '/',
  '/analytics/treasury-before-governance',
  '/cardano-governance-actions',
  '/cardano-governance-actions/[id]',
  '/cardano-governance-proposals',
  '/cardano-governance-proposals/[id]',
  '/cardano-governance-surveys',
  '/cardano-mbos-groups',
  '/cardano-mbos-groups/[slug]',
  '/cardano-treasury-funded-entities',
  '/dreps',
  '/dreps/[drepid]',
  '/dreps/[drepid]/delegators',
  '/dreps/[drepid]/notes',
  '/dreps/[drepid]/timeline',
  '/dreps/[drepid]/votes',
  '/dreps/list',
  '/learn/ai-agents',
  '/learn/api',
  '/learn/cardano-governance-action-types',
  '/learn/cardano-governance-constitution',
  '/learn/cip-1694',
  '/roadmap',
  '/sitemap',
];

/** Pages where the query selects other content, so it cannot be dropped. */
const queryRoutes: readonly BareRoutePattern[] = [
  '/cardano-governance-actions',
  '/cardano-governance-proposals',
  '/cardano-governance-surveys',
  '/dreps/list',
  '/learn/cardano-governance-constitution',
];

/** Decoded path segments, or null when the address is malformed. */
function pathSegments(pathname: string): string[] | null {
  try {
    const segments = pathname
      .replace(/\/$/, '')
      .split('/')
      .slice(1)
      .map(decodeURIComponent);
    return segments.some(
      (segment) => segment.includes('/') || segment.includes('\\'),
    )
      ? null
      : segments;
  } catch {
    return null;
  }
}

function matchBareRoute(segments: string[]): BareRoutePattern | undefined {
  const matches = bareRoutePatterns.filter((pattern) => {
    const expected = pattern.replace(/\/$/, '').split('/').slice(1);
    return (
      expected.length === segments.length &&
      expected.every((segment, index) =>
        segment.startsWith('[')
          ? Boolean(segments[index])
          : segment === segments[index],
      )
    );
  });
  // A fixed page wins over a dynamic one: /dreps/register is not a profile.
  return matches.find((pattern) => !pattern.includes('[')) ?? matches[0];
}

export function isBarePagePath(pathname: string): boolean {
  const segments = pathSegments(pathname);
  if (!segments) return false;
  if (segments[0] === 'review') {
    if (segments.length === 1) return true;
    const section = segments[1];
    return (
      isReviewSection(section) &&
      (segments.length === 2 ||
        (segments.length === 3 &&
          hasReviewItems(section) &&
          Boolean(segments[2])))
    );
  }
  return matchBareRoute(segments) !== undefined;
}

/** The one address a page has, whatever form of the ID the visitor used. */
function canonicalPath(
  pattern: BareRoutePattern,
  segments: string[],
): string | null {
  if (pattern.startsWith('/dreps/[drepid]')) {
    // Null for a sibling such as /dreps/list/votes, which is not a profile.
    const id = profileLookupId(segments[1]);
    const tab = id
      ? profileTabsFor(id).find((name) => name === (segments[2] ?? 'profile'))
      : undefined;
    return id && tab ? profileTabPath(id, tab) : null;
  }
  if (pattern === '/cardano-governance-proposals/[id]')
    return proposalPath(segments[1]);
  return `/${segments.map(encodeURIComponent).join('/')}`;
}

/**
 * The page a bare address stands for, without a language, or null when its
 * language document must stay out of search results.
 */
export function bareCanonicalPath(
  pathname: string,
  search: string,
): string | null {
  const segments = pathSegments(pathname);
  const pattern = segments && matchBareRoute(segments);
  if (!pattern || !indexableBareRoutes.includes(pattern)) return null;
  if (
    queryRoutes.includes(pattern) &&
    [...new URLSearchParams(search).keys()].some((key) => !isTrackingParam(key))
  )
    return null;
  return canonicalPath(pattern, segments);
}
