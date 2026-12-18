import { expect, test } from 'vitest';
import {
  ballotHasRationale,
  checklistCounts,
  readinessStep,
  sameChecklist,
} from '@/lib/votingCenter/readiness';
import type { ChecklistDraft } from '@/lib/votingCenter/constitutionChecklist.types';

const checklist = (
  include: boolean,
  answers: ChecklistDraft['answers'],
): ChecklistDraft => ({
  version: 1,
  actionType: 'treasury-withdrawal',
  include,
  answers,
});

test('a rationale is draft text or an included checklist with a marked answer', () => {
  const marked = { 'common.anchor': { mark: 'yes' as const, comment: '' } };
  expect(ballotHasRationale(undefined)).toBe(false);
  expect(ballotHasRationale({ rationaleDraft: null })).toBe(false);
  expect(ballotHasRationale({ rationaleDraft: ' \n ' })).toBe(false);
  expect(ballotHasRationale({ rationaleDraft: 'Because.' })).toBe(true);
  expect(ballotHasRationale({ rationale: null })).toBe(false);
  expect(
    ballotHasRationale({ rationale: { url: 'ipfs://anchor', hash: 'a' } }),
  ).toBe(true);
  expect(
    ballotHasRationale({ rationaleChecklist: checklist(false, marked) }),
  ).toBe(false);
  expect(
    ballotHasRationale({
      rationaleChecklist: checklist(true, {
        'common.anchor': { mark: null, comment: 'Only a comment' },
      }),
    }),
  ).toBe(false);
  expect(
    ballotHasRationale({ rationaleChecklist: checklist(true, marked) }),
  ).toBe(true);
  // A mark on a question outside this version's list does not count.
  expect(
    checklistCounts(
      checklist(true, { 'not.a-question': { mark: 'yes', comment: '' } }),
    ),
  ).toBe(false);
  expect(checklistCounts({ ...checklist(true, marked), version: 99 })).toBe(
    false,
  );
});

test('the next step is the vote, then the rationale, then ready', () => {
  expect(readinessStep({ vote: null, rationale: false })).toBe('chooseVote');
  expect(readinessStep({ vote: null, rationale: true })).toBe('chooseVote');
  expect(readinessStep({ vote: 'no', rationale: false })).toBe(
    'writeRationale',
  );
  expect(readinessStep({ vote: 'abstain', rationale: true })).toBe('ready');
});

test('checklists compare by value, whatever order the server returns keys in', () => {
  const a = checklist(true, {
    'common.anchor': { mark: 'yes', comment: '' },
    'treasury.amount': { mark: null, comment: 'Check' },
  });
  const b = JSON.parse(
    JSON.stringify({
      include: true,
      answers: {
        'treasury.amount': { comment: 'Check', mark: null },
        'common.anchor': { comment: '', mark: 'yes' },
      },
      actionType: 'treasury-withdrawal',
      version: 1,
    }),
  ) as ChecklistDraft;
  expect(sameChecklist(a, b)).toBe(true);
  expect(sameChecklist(a, { ...b, include: false })).toBe(false);
  expect(
    sameChecklist(a, {
      ...b,
      answers: { ...b.answers, 'common.anchor': { mark: 'no', comment: '' } },
    }),
  ).toBe(false);
  expect(sameChecklist(null, undefined)).toBe(true);
  expect(sameChecklist(a, null)).toBe(false);
});
