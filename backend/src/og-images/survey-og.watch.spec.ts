import { describe, expect, it, vi } from 'vitest';
import type { GatewaySurveys } from 'src/action-surveys/gateway-surveys';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import type { OgRenderEnqueuer } from './og-render.enqueuer';
import { OG_TYPE_NAMES, SURVEY_OG_THROTTLE_MS } from './queue';
import {
  SURVEY_OG,
  SurveyOgWatch,
  surveyOgFingerprint,
  surveyTerminal,
} from './survey-og.watch';

const TX = 'a'.repeat(64);
const ID = `${TX}#0`;

type Status = 'open' | 'closed' | 'cancelled' | 'sealed' | 'invalid';
const survey = (
  overrides: { status?: Status; [key: string]: unknown } = {},
) => ({
  tx_hash: TX,
  survey_index: 0,
  status: 'open' as Status,
  final: false,
  answers_received: 3,
  answers_counted: 3,
  ...overrides,
});

function setup() {
  const state = {
    open: [survey()] as ReturnType<typeof survey>[],
    details: new Map<string, ReturnType<typeof survey>>(),
  };
  const gateway = {
    listAll: vi.fn(async () => ({ rows: state.open })),
    details: vi.fn(async () => state.details),
  };
  const enqueuer = { changed: vi.fn(async () => true) };
  const watch = new SurveyOgWatch(
    gateway as unknown as GatewaySurveys,
    enqueuer as unknown as OgRenderEnqueuer,
  );
  return { state, gateway, enqueuer, watch };
}

describe('survey OG change watch', () => {
  it('names a registered OG type and uses the 15 minute throttle', () => {
    expect(OG_TYPE_NAMES).toContain(SURVEY_OG);
    expect(SURVEY_OG_THROTTLE_MS).toBe(15 * 60_000);
  });

  it('fingerprints responses and state, and treats only finished surveys as terminal', () => {
    expect(surveyOgFingerprint(survey())).toBe(surveyOgFingerprint(survey()));
    expect(surveyOgFingerprint(survey({ answers_received: 4 }))).not.toBe(
      surveyOgFingerprint(survey()),
    );
    expect(surveyTerminal(survey())).toBe(false);
    expect(surveyTerminal(survey({ status: 'closed' }))).toBe(false);
    expect(surveyTerminal(survey({ status: 'closed', final: true }))).toBe(
      true,
    );
    expect(surveyTerminal(survey({ status: 'cancelled' }))).toBe(true);
  });

  it('records the first view, then queues a throttled render on a new response', async () => {
    const { state, enqueuer, watch, gateway } = setup();
    await expect(watch.tick()).resolves.toEqual([]);
    expect(gateway.listAll).toHaveBeenCalledWith(
      { status: 'open', order: 'newest' },
      20,
    );
    // Sealed surveys still take responses, so their turnout still moves.
    expect(gateway.listAll).toHaveBeenCalledWith(
      { status: 'sealed', order: 'newest' },
      20,
    );
    await expect(watch.tick()).resolves.toEqual([]);
    state.open = [survey({ answers_received: 4, answers_counted: 4 })];
    await expect(watch.tick()).resolves.toEqual([ID]);
    expect(enqueuer.changed).toHaveBeenCalledWith(
      SURVEY_OG,
      ID,
      SURVEY_OG_THROTTLE_MS,
    );
  });

  it('renders a closing survey, follows it to its final tally, then forgets it', async () => {
    const { state, enqueuer, watch, gateway } = setup();
    await watch.tick();
    state.open = [];
    state.details = new Map([[ID, survey({ status: 'closed' })]]);
    await expect(watch.tick()).resolves.toEqual([ID]);
    expect(gateway.details).toHaveBeenCalledWith([{ txHash: TX, index: 0 }]);
    await expect(watch.tick()).resolves.toEqual([]);
    state.details = new Map([[ID, survey({ status: 'closed', final: true })]]);
    await expect(watch.tick()).resolves.toEqual([ID]);
    gateway.details.mockClear();
    await expect(watch.tick()).resolves.toEqual([]);
    expect(gateway.details).not.toHaveBeenCalled();
    expect(enqueuer.changed).toHaveBeenCalledTimes(2);
  });

  it('skips a run the gateway cannot answer and keeps its last view', async () => {
    const { state, enqueuer, watch, gateway } = setup();
    await watch.tick();
    gateway.listAll.mockRejectedValueOnce(
      new GatewayGovernanceUnavailable('surveys', 503),
    );
    await expect(watch.tick()).resolves.toEqual([]);
    state.open = [survey({ answers_received: 9 })];
    await expect(watch.tick()).resolves.toEqual([ID]);
    expect(enqueuer.changed).toHaveBeenCalledTimes(1);
  });
});
