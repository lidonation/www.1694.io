import type { KeyboardEvent } from 'react';
import { expect, test, vi } from 'vitest';
import { toggleOnActivationKey } from '@/components/ui/collapsibleKeys';

const key = (name: string, repeat = false) =>
  ({
    key: name,
    repeat,
    preventDefault: vi.fn(),
  }) as unknown as KeyboardEvent<HTMLElement> & {
    preventDefault: ReturnType<typeof vi.fn>;
  };

test('Enter and Space toggle once per press; other keys and repeats pass through', () => {
  let open = false;
  const onKeyDown = toggleOnActivationKey((next) => {
    open = typeof next === 'function' ? next(open) : next;
  });
  const enter = key('Enter');
  onKeyDown(enter);
  expect(open).toBe(true);
  expect(enter.preventDefault).toHaveBeenCalledOnce();
  onKeyDown(key(' '));
  expect(open).toBe(false);
  const held = key(' ', true);
  onKeyDown(held);
  const tab = key('Tab');
  onKeyDown(tab);
  expect(open).toBe(false);
  expect(held.preventDefault).not.toHaveBeenCalled();
  expect(tab.preventDefault).not.toHaveBeenCalled();
});
