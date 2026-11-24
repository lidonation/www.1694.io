import { execFileSync } from 'node:child_process';
import { screen, within } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { ComponentGallery } from '@/app/[locale]/dev/components/ComponentGallery';
import ComponentsPage, {
  metadata,
} from '@/app/[locale]/dev/components/page.dev';
import { expectNoAxeViolations, renderUi } from '../components/ui/helpers';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/en/dev/components',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const groups = [
  'Button: primary',
  'Button: secondary',
  'Button: text',
  'Icon button',
  'Link',
  'Field',
  'Search field',
  'Select button',
  'Filter chip',
  'Tabs',
  'Breadcrumbs',
  'Menu',
  'Pagination',
  'Table',
  'Modal',
  'Status and feedback',
];

function pageExtensions(nodeEnv: 'development' | 'production' | 'test') {
  return JSON.parse(
    execFileSync(
      process.execPath,
      [
        '-e',
        "console.log(JSON.stringify(require('./next.config.js').pageExtensions))",
      ],
      { cwd: process.cwd(), env: { ...process.env, NODE_ENV: nodeEnv } },
    ).toString(),
  ) as string[];
}

describe('/dev/components', () => {
  test('renders every control in a light and a dark theme', () => {
    renderUi(<ComponentsPage />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    for (const [theme, name] of [
      ['light', 'Light'],
      ['dark', 'Dark'],
    ]) {
      const region = screen.getByRole('region', { name });
      expect(region).toHaveAttribute('data-theme', theme);
      for (const group of groups) {
        expect(
          within(region).getByRole('heading', { level: 3, name: group }),
        ).toBeInTheDocument();
      }
      for (const state of ['default', 'hover', 'focus', 'disabled']) {
        expect(within(region).getAllByText(state).length).toBeGreaterThan(0);
      }
      for (const state of ['pending', 'error', 'applied', 'external']) {
        expect(within(region).getAllByText(state).length).toBeGreaterThan(0);
      }
    }
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  test('the whole page has no axe violations', async () => {
    const { container } = renderUi(<ComponentGallery />);
    await expectNoAxeViolations(container);
  });

  test('the page is only routed outside production builds', () => {
    expect(pageExtensions('development')).toContain('dev.tsx');
    expect(pageExtensions('test')).toContain('dev.tsx');
    expect(pageExtensions('production')).not.toContain('dev.tsx');
    expect(pageExtensions('production')).toEqual(['tsx', 'ts', 'jsx', 'js']);
  });
});
