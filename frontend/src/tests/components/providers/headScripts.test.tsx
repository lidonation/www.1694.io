import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicEnvScript } from '@/components/providers/PublicEnvScript';
import { ThemeInitScript } from '@/components/providers/ThemeInitScript';

const inserted = vi.hoisted(() => [] as (() => ReactNode)[]);
vi.mock('next/navigation', () => ({
  useServerInsertedHTML: (insert: () => ReactNode) => inserted.push(insert),
}));

beforeEach(() => inserted.splice(0));
afterEach(() => vi.unstubAllEnvs());

describe('head scripts (#763)', () => {
  it.each([
    ['public env', PublicEnvScript],
    ['theme', ThemeInitScript],
  ])('%s script is server HTML that React never hydrates', (_, Script) => {
    expect(renderToStaticMarkup(<Script />)).toBe('');
    expect(inserted).toHaveLength(1);
    expect(renderToStaticMarkup(inserted[0]())).toMatch(/^<script/);
    // Next asks again for every streamed chunk.
    expect(inserted[0]()).toBeNull();
  });

  it('serves the deployment settings under a stable id', () => {
    vi.stubEnv('NEXT_PUBLIC_IPFS_GATEWAY', 'https://ipfs.example');
    renderToStaticMarkup(<PublicEnvScript />);
    const html = renderToStaticMarkup(inserted[0]());
    expect(html).toContain('id="public-env"');
    expect(html).toContain('https://ipfs.example');
  });
});
