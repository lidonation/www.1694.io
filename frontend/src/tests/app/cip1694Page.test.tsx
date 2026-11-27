// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { ReactElement } from 'react';

vi.mock('@/lib/cip1694/source', () => ({
  loadCip: vi.fn().mockResolvedValue({ kind: 'error' }),
}));
vi.mock('@/lib/cip1694/history.server', () => ({
  loadHistoryPage: vi.fn().mockRejectedValue(new Error('backend down')),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CIP-1694 page archive loading', () => {
  it('keeps the reader when the archive fails and reports the failure server-side', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { default: Page } =
      await import('@/app/[locale]/learn/cip-1694/page');
    const page = (await Page()) as ReactElement<{
      history: ReactElement<{ initial: unknown }>;
      workstreams: ReactElement;
    }>;
    expect(page.props.history.props.initial).toBeNull();
    expect(page.props.workstreams).toBeTruthy();
    expect(warn).toHaveBeenCalledWith(
      'CIP-1694 conversation archive unavailable',
      expect.any(Error),
    );
  });
});
