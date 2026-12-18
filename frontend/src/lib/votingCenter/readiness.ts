import type { Choice } from '@/services/requests/votingCenter';
import { markedChecklistItems } from './constitutionChecklist';
import type { ChecklistDraft } from './constitutionChecklist.types';

type RationaleSource = {
  rationale?: { url: string; hash: string } | null;
  rationaleDraft?: string | null;
  rationaleChecklist?: ChecklistDraft | null;
};

/** A checklist counts as a rationale once it is included and has a marked answer. */
export const checklistCounts = (checklist?: ChecklistDraft | null) =>
  Boolean(checklist?.include && markedChecklistItems(checklist).length);

/** Reads the server copy so every device agrees on whether a vote has a rationale. */
export const ballotHasRationale = (entry?: RationaleSource | null) =>
  Boolean(
    entry?.rationale ||
    entry?.rationaleDraft?.trim() ||
    checklistCounts(entry?.rationaleChecklist),
  );

export type VoteReadiness = { vote: Choice | null; rationale: boolean };

export const readinessStep = ({ vote, rationale }: VoteReadiness) =>
  !vote ? 'chooseVote' : !rationale ? 'writeRationale' : 'ready';

const answersKey = (checklist: ChecklistDraft) =>
  Object.keys(checklist.answers)
    .sort()
    .map((id) => [
      id,
      checklist.answers[id].mark,
      checklist.answers[id].comment,
    ]);

/** Compares by value: the server's jsonb reorders object keys. */
export function sameChecklist(
  a?: ChecklistDraft | null,
  b?: ChecklistDraft | null,
) {
  if (!a || !b) return !a === !b;
  return (
    a.version === b.version &&
    a.actionType === b.actionType &&
    a.include === b.include &&
    JSON.stringify(answersKey(a)) === JSON.stringify(answersKey(b))
  );
}
