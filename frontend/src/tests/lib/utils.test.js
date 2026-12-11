import { afterEach, describe, test, expect, vi } from 'vitest';
import {
  handleCopyText,
  formatAsCurrency,
  formatNumberTimeToReadable,
  lovelaceToAda,
} from '@/lib/utils';

describe('honest formatters (issue 227)', () => {
  test('formatNumberTimeToReadable(undefined/null) has no Invalid Date', () => {
    expect(formatNumberTimeToReadable(undefined)).toBe('Unknown date');
    expect(formatNumberTimeToReadable(null)).toBe('Unknown date');
    expect(formatNumberTimeToReadable('')).toBe('Unknown date');
  });

  test('formatNumberTimeToReadable parses ISO strings, not Jan 1970', () => {
    const out = formatNumberTimeToReadable('2025-04-30T08:12:57.000Z');
    expect(out).not.toContain('1970');
    expect(out).toContain('2025');
  });

  test('formatNumberTimeToReadable preserves numeric timestamp strings', () => {
    const out = formatNumberTimeToReadable('1722470400000');
    expect(out).not.toBe('Unknown date');
    expect(out).toContain('2024');
  });

  test('formatAsCurrency(undefined) has no NaN, null has no misleading 0', () => {
    expect(formatAsCurrency(undefined)).toBe('Unknown');
    expect(formatAsCurrency(null)).toBe('Unknown');
    expect(formatAsCurrency(Number.NaN)).toBe('Unknown');
  });

  test('lovelaceToAda(undefined/null) returns null, not NaN/0', () => {
    expect(lovelaceToAda(undefined)).toBeNull();
    expect(lovelaceToAda(null)).toBeNull();
    expect(lovelaceToAda(1000000)).toBe(1);
  });
});

describe('clipboard recovery (issue 295)', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('keeps the existing success payload and writes the full value', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const success = vi.fn();
    const failure = vi.fn();
    await handleCopyText('the entire ID', success, failure);
    expect(writeText).toHaveBeenCalledWith('the entire ID');
    expect(success).toHaveBeenCalledWith('Copied!');
    expect(failure).not.toHaveBeenCalled();
  });

  test.each(['reject', 'throw', 'missing'])(
    '%s uses the optional failure callback, not success',
    async (mode) => {
      const error = new Error('Clipboard refused');
      const writeText =
        mode === 'reject'
          ? vi.fn().mockRejectedValue(error)
          : vi.fn(() => {
              throw error;
            });
      vi.stubGlobal(
        'navigator',
        mode === 'missing' ? {} : { clipboard: { writeText } },
      );
      const success = vi.fn();
      const failure = vi.fn();
      await handleCopyText('whole ID', success, failure);
      expect(success).not.toHaveBeenCalled();
      expect(failure).toHaveBeenCalledOnce();
    },
  );
});
