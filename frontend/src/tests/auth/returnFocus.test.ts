import { expect, test } from 'vitest';
import { captureReturnFocus } from '@/auth/returnFocus';
test('focus returns to a replacement of the originating editor control after the account tree remounts', () => {
  const input = document.createElement('textarea');
  input.id = 'note-body';
  document.body.append(input);
  input.focus();
  const target = captureReturnFocus();
  input.remove();
  const restored = document.createElement('textarea');
  restored.id = 'note-body';
  document.body.append(restored);
  expect(target()).toBe(restored);
  restored.remove();
});

test('focus is not moved to an unrelated control when the original cannot be identified uniquely', () => {
  const origin = document.createElement('button');
  origin.textContent = 'Delegate';
  document.body.append(origin);
  origin.focus();
  const target = captureReturnFocus();
  origin.remove();
  const first = document.createElement('button');
  first.textContent = 'Delegate';
  const second = document.createElement('button');
  second.textContent = 'Delegate';
  document.body.append(first, second);
  expect(target()).toBeNull();
  second.remove();
  expect(target()).toBe(first);
  first.remove();
});

test('an unnamed control without text is not matched to another empty control', () => {
  const origin = document.createElement('button');
  document.body.append(origin);
  origin.focus();
  const target = captureReturnFocus();
  origin.remove();
  const other = document.createElement('button');
  document.body.append(other);
  expect(target()).toBeNull();
  other.remove();
});
