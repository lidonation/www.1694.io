import { blake2bHex } from 'blakejs';
import { describe, expect, test } from 'vitest';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import type {
  GatewayAction,
  GatewayActions,
} from '../governance/gateway-actions';
import { activeActions, assignments } from './action-survey.store';
import {
  formerPresentationTitles,
  presentation,
} from './definition-transaction';
import type {
  GatewaySurvey,
  GatewaySurveys,
  SurveyDetail,
} from './gateway-surveys';

const OWNER = 'c'.repeat(56);
const ref = `${'a'.repeat(64)}#0`;
const action = (over: Partial<GatewayAction> = {}): GatewayAction => ({
  id: 'gov_action1x',
  tx_hash: 'a'.repeat(64),
  cert_index: 0,
  governance_type: 'info_action',
  status: 'voting_open',
  deposit: null,
  return_address: null,
  submitted_epoch: 1,
  submitted_at: '2020-01-01T00:00:00Z',
  expiration: 9,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: null,
  anchor_hash: null,
  ...over,
});
const survey = (
  tx: string,
  over: Partial<GatewaySurvey> = {},
): GatewaySurvey => ({
  tx_hash: tx.repeat(64),
  survey_index: 0,
  slot: 100,
  spec_version: 5,
  owner: { kind: 0, hash: 'f'.repeat(56) },
  eligible_roles: [0, 3],
  end_epoch: 9,
  submission_mode: 0,
  content_anchor: null,
  linked_actions: [{ tx_hash: 'a'.repeat(64), index: 0, valid: true }],
  valid: true,
  cancellation: null,
  ...over,
});
const detail = (
  base: GatewaySurvey,
  options: string[] | null = ['Yes', 'No', 'Abstain'],
): SurveyDetail => ({
  ...base,
  questions: [
    {
      question_index: 0,
      type_tag: 1,
      required: true,
      options,
      option_count: 3,
    },
  ],
});
const presentationHash = blake2bHex(presentation(ref), undefined, 32);
const owned = (over: Partial<GatewaySurvey> = {}) =>
  survey('9', {
    owner: { kind: 0, hash: OWNER },
    content_anchor: { url: 'ipfs://p', hash: presentationHash },
    linked_actions: [],
    ...over,
  });

function source({
  linked = [] as GatewaySurvey[],
  own = [] as GatewaySurvey[],
  details = [] as SurveyDetail[],
  content = null as unknown,
  fail = false,
}) {
  const surveys = {
    linked: (refs: string[]) => {
      if (fail) throw new GatewayGovernanceUnavailable('surveys', 503);
      return Promise.resolve(new Map(refs.map((r) => [r, linked])));
    },
    owned: () => Promise.resolve({ rows: own, slot: 500, current: true }),
    details: () =>
      Promise.resolve(
        new Map(details.map((d) => [`${d.tx_hash}#${d.survey_index}`, d])),
      ),
    contentDocument: () => Promise.resolve(content),
  } as unknown as GatewaySurveys;
  const gateway = {
    openActions: () => Promise.resolve([action()]),
  } as unknown as GatewayActions;
  return { surveys, owner: OWNER, gateway };
}

const read = async (s: ReturnType<typeof source>) => {
  const actions = await activeActions(s, s.gateway, 5);
  return { actions, picked: assignments(actions) };
};

describe('action surveys from the gateway', () => {
  test('a valid linked survey with a Yes/No/Abstain question is linked', async () => {
    const linked = survey('b');
    const { picked } = await read(
      source({ linked: [linked], details: [detail(linked)] }),
    );
    expect(picked[0].stakeholder).toMatchObject({
      txHash: 'b'.repeat(64),
      source: 'linked',
    });
  });

  test('two valid linked surveys yield no linked survey', async () => {
    const one = survey('b');
    const two = survey('d');
    const { actions } = await read(
      source({ linked: [one, two], details: [detail(one), detail(two)] }),
    );
    expect(actions[0].linked).toBeNull();
  });

  test('an invalid link or wrong end epoch is not linked', async () => {
    const invalid = survey('b', {
      linked_actions: [{ tx_hash: 'a'.repeat(64), index: 0, valid: false }],
    });
    const late = survey('d', { end_epoch: 10 });
    const { actions } = await read(
      source({
        linked: [invalid, late],
        details: [detail(invalid), detail(late)],
      }),
    );
    expect(actions[0].linked).toBeNull();
  });

  test('count-only options use hash-checked content labels', async () => {
    const anchored = survey('b', {
      content_anchor: { url: 'ipfs://c', hash: '1'.repeat(64) },
    });
    const ok = await read(
      source({
        linked: [anchored],
        details: [detail(anchored, null)],
        content: { questions: [{ options: ['No', 'Yes', 'Abstain'] }] },
      }),
    );
    expect(ok.actions[0].linked?.options).toEqual({
      yes: 1,
      no: 0,
      abstain: 2,
    });
    const pending = await read(
      source({ linked: [anchored], details: [detail(anchored, null)] }),
    );
    expect(pending.actions[0]).toMatchObject({
      linked: null,
      anchor_pending: true,
    });
  });

  test('a platform survey is found by owner and presentation hash', async () => {
    const { actions, picked } = await read(source({ own: [owned()] }));
    expect(actions[0].published).toBe(true);
    expect(picked[0].stakeholder).toMatchObject({
      txHash: '9'.repeat(64),
      source: 'platform',
    });
    const other = await read(
      source({
        own: [owned({ content_anchor: { url: 'x', hash: '2'.repeat(64) } })],
      }),
    );
    expect(other.actions[0]).toMatchObject({
      published: false,
      platform: null,
    });
  });

  test('an owned invalid survey is published without a platform survey', async () => {
    const { actions } = await read(source({ own: [owned({ valid: false })] }));
    expect(actions[0]).toMatchObject({ published: true, platform: null });
  });

  test('an owned survey that delegator signals would not count is not the platform survey', async () => {
    for (const over of [{ spec_version: 4 }, { submission_mode: 1 }]) {
      const { actions } = await read(source({ own: [owned(over)] }));
      expect(actions[0]).toMatchObject({ published: true, platform: null });
    }
  });

  test('an SPO/CC-only owned survey is the role extension', async () => {
    const { actions, picked } = await read(
      source({
        own: [owned(), owned({ survey_index: 1, eligible_roles: [1, 2] })],
      }),
    );
    expect(actions[0].extension_published).toBe(true);
    expect(picked[0].spo).toMatchObject({ index: 1, source: 'platform' });
  });

  test('a gateway failure propagates instead of reading as no survey', async () => {
    await expect(read(source({ fail: true }))).rejects.toBeInstanceOf(
      GatewayGovernanceUnavailable,
    );
  });
});

test('a platform survey published under the former title is still recognised', async () => {
  const [title] = formerPresentationTitles(ref);
  const former = owned({
    content_anchor: {
      url: 'ipfs://p',
      hash: blake2bHex(presentation(ref, title), undefined, 32),
    },
  });
  const { actions } = await read(source({ own: [former] }));
  expect(actions[0]).toMatchObject({
    published: true,
    platform: { txHash: former.tx_hash },
  });
});
