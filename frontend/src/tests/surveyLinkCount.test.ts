import { expect, test } from 'vitest';
import { surveyLinkCount } from '@/components/surveys/surveyRows';
import { surveyListRow } from '@/services/requests/surveys.contract';

const action = 'a'.repeat(64);
const count = (fields: object) =>
  surveyLinkCount(
    surveyListRow.parse({
      tx_hash: 'b'.repeat(64),
      survey_index: 0,
      spec_version: 5,
      source: 'voting-center',
      valid: true,
      eligible_roles: [3],
      end_epoch: 682,
      submission_mode: 0,
      ...fields,
    }),
  );
const link = { tx_hash: action, index: 0, valid: true };

test('a poll that names its action counts as linked', () => {
  expect(count({ action_ref: `${action}#0` })).toBe(1);
});

test('an action linked both ways counts once', () => {
  expect(count({ action_ref: `${action}#0`, linked_actions: [link] })).toBe(1);
});

test('different actions each count', () => {
  expect(count({ action_ref: `${action}#1`, linked_actions: [link] })).toBe(2);
});

test('invalid links and surveys without an action do not count', () => {
  expect(count({ linked_actions: [{ ...link, valid: false }] })).toBe(0);
  expect(count({ action_ref: null })).toBe(0);
  expect(count({})).toBe(0);
});
