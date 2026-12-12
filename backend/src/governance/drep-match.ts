import { isVotingOption } from './drep-stake.util';
import {
  MIN_SHARED_ACTIONS,
  type DrepMatch,
  type DrepMatches,
} from './drep-match.contract';

export function matchScore(
  matchedActions: number,
  sharedActions: number,
): DrepMatch {
  return {
    matchedActions,
    sharedActions,
    percentage:
      sharedActions < MIN_SHARED_ACTIONS
        ? null
        : Math.round((100 * matchedActions) / sharedActions),
  };
}

export function matchForDrep(matches: DrepMatches, id: string, key = id) {
  return isVotingOption(id) ? null : (matches.get(key) ?? matchScore(0, 0));
}

export function compareDrepMatches(
  a: string,
  b: string,
  left: DrepMatch | null,
  right: DrepMatch | null,
  order: string,
) {
  let tie = 0;
  if (a < b) tie = -1;
  if (a > b) tie = 1;
  if (!left || !right) return Number(!left) - Number(!right) || tie;
  const scored =
    Number(left.percentage === null) - Number(right.percentage === null);
  if (scored) return scored;
  const ratio =
    left.percentage !== null && right.percentage !== null
      ? (left.matchedActions * right.sharedActions -
          right.matchedActions * left.sharedActions) *
        (order === 'ASC' ? 1 : -1)
      : 0;
  return ratio || right.sharedActions - left.sharedActions || tie;
}
