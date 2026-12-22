import { expect, it } from 'vitest';
import { Slots } from './slots';

it('runs a bounded number of tasks, in order, and frees a slot on failure', async () => {
  const slots = new Slots(2);
  const started: number[] = [];
  const finish: (() => void)[] = [];
  const tasks = [0, 1, 2].map((n) =>
    slots.run(async () => {
      started.push(n);
      await new Promise<void>((resolve) => finish.push(resolve));
      if (n === 0) throw new Error('failed');
      return n;
    }),
  );
  expect(started).toEqual([0, 1]);
  expect(slots.waiting).toBe(1);
  finish[0]();
  await expect(tasks[0]).rejects.toThrow('failed');
  expect(started).toEqual([0, 1, 2]);
  expect(slots.waiting).toBe(0);
  finish[1]();
  finish[2]();
  expect(await Promise.all(tasks.slice(1))).toEqual([1, 2]);
});
