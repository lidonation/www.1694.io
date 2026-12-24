import { hasReviewItems, isReviewSection } from '@/lib/reviewRoutes';

// Keep in step with production pages; bareRoutes.test.ts checks filesystem parity.
export const bareRoutePatterns = [
  '/analytics',
  '/analytics/dreps',
  '/analytics/governance-actions',
  '/analytics/voting-bodies',
  '/analytics/delegation',
  '/cardano-governance-actions',
  '/cardano-governance-actions/[id]',
  '/cardano-governance-actions/[id]/votes',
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
  '/learn/cardano-governance-constitution',
  '/learn/cip-1694',
  '/',
  '/profile-status',
  '/proposal-detail-status',
  '/cardano-governance-proposals',
  '/cardano-governance-proposals/[id]',
  '/my-donations',
  '/sitemap',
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

export function isBarePagePath(pathname: string): boolean {
  let segments: string[];
  try {
    segments = pathname
      .replace(/\/$/, '')
      .split('/')
      .slice(1)
      .map(decodeURIComponent);
  } catch {
    return false;
  }
  if (
    segments.some((segment) => segment.includes('/') || segment.includes('\\'))
  )
    return false;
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
  return bareRoutePatterns.some((pattern) => {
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
}
