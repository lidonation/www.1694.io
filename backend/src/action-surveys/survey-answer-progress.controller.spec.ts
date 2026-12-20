import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import { expect, test, vi } from 'vitest';
import { surveyAnswerProgress } from './survey-answer-progress.contract';
import { SurveyAnswerProgressController } from './survey-answer-progress.controller';

const tx = 'a'.repeat(64);
const progress = {
  drafts: { '0': { choices: [1] }, '2': { values: { '0': '5' } } },
  position: 1,
  rationale: null,
};
const setup = () => {
  const require = vi.fn().mockResolvedValue({
    role: 'delegator',
    credential: 'stake1',
    networkId: 0,
  });
  const store = {
    read: vi.fn().mockResolvedValue(null),
    save: vi.fn().mockResolvedValue({ progress, updatedAt: new Date(0) }),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  return {
    require,
    store,
    controller: new SurveyAnswerProgressController(
      { require } as never,
      store as never,
    ),
  };
};
const ask = (query: Record<string, string>) =>
  ({ query }) as unknown as Request;

test('progress is stored under the verified identity, never one from the body', async () => {
  const { controller, require, store } = setup();
  const request = ask({ role: 'stakeholder', credential: 'stake1' });
  await controller.save({ tx, index: 3 }, progress, request);
  expect(require).toHaveBeenCalledWith(request, 'delegator');
  expect(store.save).toHaveBeenCalledWith(
    { role: 'delegator', credential: 'stake1' },
    tx,
    3,
    progress,
  );
  expect(await controller.read({ tx, index: 3 }, request)).toEqual({
    progress: null,
  });
  await controller.remove({ tx, index: 3 }, request);
  expect(store.remove).toHaveBeenCalledWith(
    { role: 'delegator', credential: 'stake1' },
    tx,
    3,
  );
  expect(
    surveyAnswerProgress.safeParse({ ...progress, credential: 'other' })
      .success,
  ).toBe(false);
});

test('a request naming another credential is refused before anything is read', async () => {
  const { controller, store } = setup();
  await expect(
    controller.read({ tx, index: 0 }, ask({ credential: 'stake2' })),
  ).rejects.toBeInstanceOf(ForbiddenException);
  expect(store.read).not.toHaveBeenCalled();
});

test('the contract bounds every field', () => {
  const ok = (value: unknown) => surveyAnswerProgress.safeParse(value).success;
  expect(ok(progress)).toBe(true);
  expect(ok({ ...progress, position: 256 })).toBe(false);
  expect(ok({ ...progress, rationale: 'x'.repeat(5001) })).toBe(false);
  expect(ok({ ...progress, drafts: { '01': {} } })).toBe(false);
  expect(ok({ ...progress, drafts: { '0': { number: '1'.repeat(33) } } })).toBe(
    false,
  );
  expect(ok({ ...progress, drafts: { '0': { choices: [256] } } })).toBe(false);
  expect(ok({ ...progress, drafts: { '0': { other: true } } })).toBe(false);
});
