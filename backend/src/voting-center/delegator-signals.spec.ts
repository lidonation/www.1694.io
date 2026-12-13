import { blake2bHex } from 'blakejs';
import { bech32 } from 'bech32';
import { describe, expect, it } from 'vitest';
import type { SurveySource } from '../action-surveys/action-survey.store';
import { presentation } from '../action-surveys/definition-transaction';
import type {
  GatewaySurveys,
  SurveyDetail,
  SurveyResponse,
} from '../action-surveys/gateway-surveys';
import type {
  GatewayAction,
  GatewayActions,
} from '../governance/gateway-actions';
import { readSignals } from './delegator-signals';

const OWNER = 'c'.repeat(56);
const stakeHash = 'e'.repeat(56);
const address = bech32.encode(
  'stake_test',
  bech32.toWords(Buffer.from(`e0${stakeHash}`, 'hex')),
);
const linkedRef = `${'a'.repeat(64)}#0`;
const platformRef = `${'b'.repeat(64)}#1`;
const action = (ref: string): GatewayAction => {
  const [tx_hash, index] = ref.split('#');
  return {
    id: ref,
    tx_hash,
    cert_index: Number(index),
    governance_type: 'info_action',
    status: 'voting_open',
    deposit: null,
    return_address: null,
    submitted_epoch: 1,
    submitted_at: null,
    expiration: 9,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    anchor_url: null,
    anchor_hash: null,
  };
};
const detail = (
  tx: string,
  over: Partial<SurveyDetail> = {},
): SurveyDetail => ({
  tx_hash: tx.repeat(64),
  survey_index: 0,
  slot: 10,
  spec_version: 5,
  owner: { kind: 0, hash: 'f'.repeat(56) },
  eligible_roles: [0, 3],
  end_epoch: 9,
  submission_mode: 0,
  content_anchor: null,
  linked_actions: [],
  valid: true,
  cancellation: null,
  questions: [
    {
      question_index: 0,
      type_tag: 1,
      required: true,
      options: ['No', 'Yes', 'Abstain'],
      option_count: 3,
    },
  ],
  ...over,
});
const answer = (
  tx: string,
  option: number,
  slot: number,
  counted = true,
): SurveyResponse => ({
  slot,
  tx_index: 0,
  response_index: 0,
  answers: [{ tag: 1, question: 0, option }],
  counted,
  credential: { kind: 0, hash: stakeHash },
  survey: { tx_hash: tx.repeat(64), index: 0 },
});

function setup(rows: SurveyResponse[], current = true) {
  const platformDocument = presentation(platformRef);
  const details = [
    detail('1', {
      linked_actions: [{ tx_hash: 'a'.repeat(64), index: 0, valid: true }],
    }),
    detail('2', {
      owner: { kind: 0, hash: OWNER },
      content_anchor: {
        url: 'ipfs://p',
        hash: blake2bHex(platformDocument, undefined, 32),
      },
      questions: [
        {
          question_index: 0,
          type_tag: 1,
          required: true,
          options: null,
          option_count: 3,
        },
      ],
    }),
  ];
  const surveys = {
    responses: () => Promise.resolve({ rows, slot: 500, epoch: 7, current }),
    details: () =>
      Promise.resolve(
        new Map(details.map((d) => [`${d.tx_hash}#${d.survey_index}`, d])),
      ),
    contentDocument: () =>
      Promise.resolve(JSON.parse(platformDocument.toString())),
  } as unknown as GatewaySurveys;
  const gateway = {
    byIds: (refs: string[]) =>
      Promise.resolve(new Map(refs.map((ref) => [ref, action(ref)]))),
  } as unknown as GatewayActions;
  const source: SurveySource = { surveys, owner: OWNER };
  return { source, gateway };
}

describe('readSignals', () => {
  it('maps counted answers to actions through linked and platform surveys', async () => {
    const { source, gateway } = setup([
      answer('1', 1, 100),
      answer('2', 1, 120),
    ]);
    const { snapshot, answers } = await readSignals(source, gateway, address);
    expect(snapshot).toEqual({ slot: '500', epoch: 7 });
    expect(answers).toEqual([
      { action: platformRef, choice: 'no', slot: '120', tx_index: 0 },
      { action: linkedRef, choice: 'yes', slot: '100', tx_index: 0 },
    ]);
  });

  it('keeps only the newest answer per action and ignores uncounted ones', async () => {
    const { source, gateway } = setup([
      answer('1', 0, 100),
      answer('1', 2, 150),
      answer('1', 1, 200, false),
    ]);
    const { answers } = await readSignals(source, gateway, address);
    expect(answers).toEqual([
      { action: linkedRef, choice: 'abstain', slot: '150', tx_index: 0 },
    ]);
  });

  it('refuses a stale gateway read', async () => {
    const { source, gateway } = setup([answer('1', 1, 100)], false);
    await expect(readSignals(source, gateway, address)).rejects.toThrow(
      'stale',
    );
  });
});
