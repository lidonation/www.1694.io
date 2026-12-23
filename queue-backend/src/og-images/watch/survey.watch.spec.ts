import { expect, it, vi } from 'vitest';
import { SURVEY_OG_THROTTLE_MS } from '../queue';
import { backendSurveyReader, type SurveyProgress } from '../types/survey';
import { watchHarness } from './og-watch.fixture';
import { surveyFinal, surveyWatch } from './survey.watch';

const TX = 'ab'.repeat(32);
const ID = `${TX}#0`;
const survey = (overrides: Partial<SurveyProgress> = {}): SurveyProgress => ({
  tx_hash: TX,
  survey_index: 0,
  status: 'open',
  final: false,
  answers_received: 6,
  answers_counted: 4,
  ...overrides,
});

function setup() {
  const world = {
    live: [survey()],
    left: null as SurveyProgress | null,
  };
  const progress = vi.fn(async () => world.left);
  const watch = surveyWatch({ live: async () => world.live, progress });
  const h = watchHarness();
  return { world, progress, h, run: () => h.run(watch) };
}

it('queues a survey held 15 minutes when a response arrives or is counted', async () => {
  const { world, h, run } = setup();
  await run();
  world.live = [survey({ answers_received: 7 })];
  await run();
  world.live = [survey({ answers_received: 7, answers_counted: 5 })];
  await run();
  await run();
  expect(h.taken()).toEqual([`survey/${ID}`, `survey/${ID}`]);
  expect(h.delays.get('survey')).toBe(SURVEY_OG_THROTTLE_MS);
});

it('follows a survey that left the live list to its final tally, then forgets it', async () => {
  const { world, progress, h, run } = setup();
  await run();
  world.live = [];
  world.left = survey({ status: 'closed' });
  await run();
  await run();
  expect(h.taken()).toEqual([`survey/${ID}`]);
  world.left = survey({ status: 'closed', final: true });
  await run();
  expect(progress).toHaveBeenCalledWith(TX, 0);
  expect(h.taken()).toEqual([`survey/${ID}`]);
  progress.mockClear();
  await run();
  expect(progress).not.toHaveBeenCalled();
});

it('still draws the live surveys when one that left the list cannot be read', async () => {
  const { world, progress, h, run } = setup();
  world.live = [survey(), survey({ survey_index: 1 })];
  await run();
  world.live = [survey({ survey_index: 1, answers_received: 7 })];
  world.left = survey({ status: 'closed' });
  progress.mockRejectedValueOnce(new Error('answered 500'));
  await expect(run()).rejects.toThrow(`${ID} (answered 500)`);
  expect(h.taken()).toEqual([`survey/${TX}#1`]);
  await run();
  expect(h.taken()).toEqual([`survey/${ID}`]);
});

it('forgets a survey the chain no longer has', async () => {
  const { world, run } = setup();
  await run();
  world.live = [];
  expect(await run()).toMatchObject({ watched: 0, queued: 0 });
});

it.each([
  ['open', false, false],
  ['sealed', false, false],
  ['closed', false, false],
  ['closed', true, true],
  ['cancelled', false, true],
  ['invalid', false, true],
])('a %s survey with final=%s is finished: %s', (status, final, finished) => {
  expect(surveyFinal(survey({ status, final }))).toBe(finished);
});

it('reads one survey from the backend: null when unknown, an error when it cannot', async () => {
  const respond = (status: number, body: unknown = {}) =>
    new Response(JSON.stringify(body), { status });
  const fetcher = vi.fn(async () => respond(200, { data: survey() }));
  const reader = backendSurveyReader(() => 'http://backend', fetcher);
  await expect(reader.progress(TX, 0)).resolves.toEqual(survey());
  expect(fetcher).toHaveBeenCalledWith(
    `http://backend/surveys/${TX}/0`,
    expect.anything(),
  );
  fetcher.mockResolvedValueOnce(respond(404));
  await expect(reader.progress(TX, 0)).resolves.toBeNull();
  fetcher.mockResolvedValueOnce(respond(503));
  await expect(reader.live()).rejects.toThrow('503');
});
