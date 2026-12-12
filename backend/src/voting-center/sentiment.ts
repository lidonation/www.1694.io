import type { ChainStatus, Choice, Signals } from './drep-queue.contract';

/** A share of the signals counted, in tenths of a percent, rounded half up (spec 20, 7.1). */
const tenths = (part: number, total: number) =>
  Math.floor((2000 * part + total) / (2 * total));

export function tally(answers: readonly Choice[]): Signals {
  const counts = { yes: 0, no: 0, abstain: 0 };
  for (const answer of answers) counts[answer] += 1;
  const count = answers.length;
  const ranked = (Object.entries(counts) as [Choice, number][]).sort(
    (a, b) => b[1] - a[1],
  );
  const [[first, top], [, second]] = ranked;
  if (!count) return { count, ...counts, lead: null, tooClose: false };
  return {
    count,
    ...counts,
    lead: top === second ? null : first,
    tooClose: tenths(top, count) - tenths(second, count) < 50,
  };
}

/**
 * Spec 20, section 5: Changed when, after the vote, the delegators' leading
 * choice by headcount moved to a choice that is not the vote. `atVote` is the
 * tally of the answers given up to the vote's transaction; null when the vote's
 * chain position is unknown, which never reads as Changed. A lean that is too
 * close to call (F2) is not a lean.
 */
export function chainStatus(
  vote: { choice: Choice } | null,
  atVote: Signals | null,
  now: Signals,
): ChainStatus {
  if (!vote) return { kind: 'open' };
  const lean = now.lead;
  if (
    atVote &&
    lean &&
    !now.tooClose &&
    lean !== vote.choice &&
    lean !== atVote.lead
  )
    return { kind: 'changed', vote: vote.choice, lean };
  return { kind: 'voted', vote: vote.choice };
}
