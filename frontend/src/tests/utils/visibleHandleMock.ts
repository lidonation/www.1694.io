import { beforeEach, vi } from 'vitest';
import type { VisibleHandleOptions } from '@/hooks/visibleAdaHandle.types';

const handles = vi.hoisted(() => ({
  lookup:
    vi.fn<
      (
        id: string | null | undefined,
        options?: VisibleHandleOptions,
      ) => string | undefined
    >(),
}));

vi.mock('@/hooks/useVisibleAdaHandle', () => ({
  useVisibleAdaHandle: (
    id: string | null | undefined,
    options?: VisibleHandleOptions,
  ) => {
    const handle = handles.lookup(id, options);
    return { ref: () => undefined, result: handle ? { handle } : null };
  },
}));

export { handles };

beforeEach(() => {
  handles.lookup.mockReset();
});
