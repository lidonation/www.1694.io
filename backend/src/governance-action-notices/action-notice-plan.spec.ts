import { describe, expect, it } from 'vitest';
import {
  ACTION_STAGES,
  FINAL_DAY_MS,
  planActionNotices,
  type OpenAction,
} from './action-notice-plan';

const now = new Date('2026-12-19T00:00:00Z');
const hours = (n: number) => new Date(now.getTime() + n * 3_600_000);
const action = (patch: Partial<OpenAction> = {}): OpenAction => ({
  ref: `${'a'.repeat(64)}#0`,
  expiry: 620,
  closesAt: hours(5 * 24),
  survey: false,
  ...patch,
});
const plan = (
  actions: OpenAction[],
  done: string[] = [],
  options: { epoch?: number; firstRun?: boolean } = {},
) =>
  planActionNotices(actions, new Set(done), {
    epoch: options.epoch ?? 615,
    now,
    firstRun: options.firstRun ?? false,
  });

describe('planActionNotices', () => {
  it('announces a new action to DReps and its survey to delegators once', () => {
    const a = action({ survey: true });
    expect(plan([a]).produce).toEqual([
      { ref: a.ref, stage: 'opened' },
      { ref: a.ref, stage: 'survey' },
    ]);
    expect(plan([a], [`${a.ref}:opened`, `${a.ref}:survey`])).toEqual({
      seed: [],
      produce: [],
    });
  });

  it('records the open backlog silently on the first run', () => {
    const a = action({ survey: true });
    expect(plan([a], [], { firstRun: true })).toEqual({
      seed: [
        { ref: a.ref, stage: 'opened' },
        { ref: a.ref, stage: 'survey' },
      ],
      produce: [],
    });
  });

  it('announces a survey published after the action opened', () => {
    const a = action({ survey: true });
    expect(plan([a], [`${a.ref}:opened`]).produce).toEqual([
      { ref: a.ref, stage: 'survey' },
    ]);
  });

  it('reminds when the final epoch starts, then again in the final day', () => {
    const opened = [`${'a'.repeat(64)}#0:opened`];
    const final = action({ expiry: 615, closesAt: hours(4 * 24) });
    expect(plan([final], opened).produce).toEqual([
      { ref: final.ref, stage: 'final-epoch' },
    ]);
    const lastDay = action({ expiry: 615, closesAt: hours(23) });
    expect(
      plan([lastDay], [...opened, `${final.ref}:final-epoch`]).produce,
    ).toEqual([{ ref: final.ref, stage: 'final-day' }]);
  });

  it('sends only the final-day reminder when the final epoch reminder was missed', () => {
    const a = action({ expiry: 615, closesAt: hours(2) });
    expect(plan([a], [`${a.ref}:opened`])).toEqual({
      seed: [{ ref: a.ref, stage: 'final-epoch' }],
      produce: [{ ref: a.ref, stage: 'final-day' }],
    });
  });

  it('sends reminders on the first run too', () => {
    const a = action({ expiry: 615, closesAt: hours(30) });
    expect(plan([a], [], { firstRun: true }).produce).toEqual([
      { ref: a.ref, stage: 'final-epoch' },
    ]);
  });

  it('never reminds about an expired or closed action', () => {
    expect(plan([action({ expiry: 614 })]).produce).toEqual([]);
    const closed = action({ expiry: 615, closesAt: hours(-1) });
    expect(plan([closed], [`${closed.ref}:opened`]).produce).toEqual([]);
  });

  it('sends the epoch reminder but no final-day one when the close time is unknown', () => {
    const a = action({ expiry: 615, closesAt: null });
    expect(plan([a], [`${a.ref}:opened`]).produce).toEqual([
      { ref: a.ref, stage: 'final-epoch' },
    ]);
  });

  it('never plans a recorded stage, and plans each stage at most once', () => {
    const subsets = ACTION_STAGES.reduce<string[][]>(
      (all, stage) => [...all, ...all.map((set) => [...set, stage])],
      [[]],
    );
    for (const expiry of [614, 615, 616])
      for (const left of [-1, 0, 1, 23, 24, 25, 96, null])
        for (const survey of [false, true])
          for (const firstRun of [false, true])
            for (const recorded of subsets) {
              const a = action({
                expiry,
                closesAt: left === null ? null : hours(left),
                survey,
              });
              const done = recorded.map((stage) => `${a.ref}:${stage}`);
              const result = plan([a], done, { firstRun });
              const all = [...result.seed, ...result.produce].map(
                (s) => s.stage,
              );
              expect(new Set(all).size).toBe(all.length);
              expect(all.filter((s) => recorded.includes(s))).toEqual([]);
              expect(result.produce.some((s) => s.stage === 'final-day')).toBe(
                expiry === 615 &&
                  left !== null &&
                  left > 0 &&
                  left * 3_600_000 <= FINAL_DAY_MS &&
                  !recorded.includes('final-day'),
              );
            }
  });
});
