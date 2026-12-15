import { expect, test } from 'vitest';
import { anchorCheckResult, linkKit, splitActionSurveys } from './surveyLinks';
import { surveyListRow } from './surveys.contract';

const surveyTx = 'a'.repeat(64);
const actionTx = 'b'.repeat(64);
const base = {
  tx_hash: surveyTx,
  survey_index: 0,
  spec_version: 5,
  valid: true,
  end_epoch: 617,
  eligible_roles: [0],
  submission_mode: 0,
};

test('matches links to the exact action and only marks a selected linked survey', () => {
  const link = { tx_hash: actionTx, index: 2, valid: true };
  const other = { ...link, index: 3 };
  const rows = [
    { ...base, linked_actions: [link] },
    { ...base, survey_index: 1, linked_actions: [link] },
    {
      ...base,
      survey_index: 2,
      linked_actions: [
        other,
        { ...link, valid: false, invalid_reason: 'end_epoch_mismatch' },
      ],
    },
    { ...base, survey_index: 3, linked_actions: [other] },
  ].map((row) => surveyListRow.parse(row));
  const { linked, failed } = splitActionSurveys(rows, `${actionTx}#2`, [
    { txHash: surveyTx, index: 1 },
  ]);
  expect(
    linked.map(({ survey, selected }) => [survey.survey_index, selected]),
  ).toEqual([
    [0, false],
    [1, true],
  ]);
  expect(
    failed.map(({ survey, reason }) => [survey.survey_index, reason]),
  ).toEqual([[2, 'end_epoch_mismatch']]);
});

test('keeps the entire context and the exact nonzero survey index', () => {
  const context = {
    body: {
      '@context': {
        cip179: { '@context': { surveyIndex: 'CIP179:surveyIndex' } },
      },
    },
    CIP108: 'example',
  };
  const body = {
    cip179: {
      kind: 'survey-link',
      specVersion: 5,
      surveyTxId: surveyTx,
      surveyIndex: 12,
    },
  };
  expect(
    linkKit.parse({ '@context': context, body, submitActionInEpoch: 611 }),
  ).toEqual({ '@context': context, body, submitActionInEpoch: 611 });
});

test('preserves the service instructions for failed and pending checks', () => {
  const pass = { status: 'pass' };
  const fail = {
    status: 'fail',
    reason: 'invalid_context',
    message: 'Restore the full CIP-179 context.',
  };
  const pending = {
    status: 'not_yet',
    message: 'Add the action id once it is on chain.',
  };
  const result = {
    hash: pass,
    context: fail,
    kind: pass,
    survey: pass,
    surveyIndex: pass,
    endEpoch: pending,
  };
  expect(anchorCheckResult.parse(result)).toEqual(result);
});
