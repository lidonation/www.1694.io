import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { Logo } from '@/components/ui/Logo';
import type { LogoVariant } from '@/components/ui/logo.types';
import { expectNoAxeViolations } from './helpers';

test.each(['wordmark', 'stacked', 'symbol'] satisfies LogoVariant[])(
  '%s is inline outlined artwork with one accessible name',
  async (variant) => {
    const { container } = render(<Logo variant={variant} />);
    const logo = screen.getByRole('img', { name: '1694.io' });
    expect(logo.tagName.toLowerCase()).toBe('svg');
    expect(logo).toHaveAttribute('focusable', 'false');
    expect(logo.querySelector('path')).not.toBeNull();
    expect(logo.querySelector('text, image')).toBeNull();
    await expectNoAxeViolations(container);
  },
);

test.each([
  ['wordmark', 'light'],
  ['wordmark', 'dark'],
  ['stacked', 'light'],
  ['stacked', 'dark'],
] as const)('%s uses inherited %s theme tokens', (variant, theme) => {
  const { container } = render(<Logo variant={variant} theme={theme} />);
  expect(container.firstElementChild).toHaveAttribute('data-theme', theme);
  const svg = screen.getByRole('img');
  expect(svg.querySelector('path')).toHaveAttribute(
    'fill',
    'var(--text-primary)',
  );
  expect(
    svg.querySelector('path[fill="var(--action-primary)"]'),
  ).not.toBeNull();
  expect(svg.querySelector('rect')).toHaveAttribute('fill', 'var(--accent)');
  const tokens = readFileSync('src/assets/styles/tokens.css', 'utf8');
  const rules =
    theme === 'dark' ? tokens.split("[data-theme='dark']")[1] : tokens;
  expect(rules).toContain(
    `--text-primary: ${theme === 'dark' ? '#eef1f8' : '#0b1430'}`,
  );
});

test.each([
  ['wordmark', 1, 24],
  ['stacked', 1, 48],
  ['symbol', 1, 24],
] as const)(
  '%s enforces its minimum artwork height',
  (variant, size, height) => {
    render(<Logo variant={variant} size={size} />);
    expect(screen.getByRole('img')).toHaveAttribute('height', String(height));
  },
);

test.each([24, 32, 47, 48, 96])(
  'selects the approved symbol at %d px',
  (size) => {
    render(<Logo variant="symbol" size={size} />);
    const svg = screen.getByRole('img');
    expect(svg.querySelectorAll('rect')).toHaveLength(size < 48 ? 1 : 3);
    expect(svg.querySelector('rect')).toHaveAttribute('fill', '#0033AD');
    expect(svg.querySelector('path')).toHaveAttribute('fill', '#FFFFFF');
  },
);

test.each(['wordmark', 'stacked'] as const)(
  '%s white tone matches the one-colour white master',
  (variant) => {
    const { container } = render(
      <Logo variant={variant} theme="dark" tone="white" />,
    );
    const style = (container.firstElementChild as HTMLElement).style;
    for (const token of ['--text-primary', '--action-primary', '--accent'])
      expect(style.getPropertyValue(token)).toBe('#FFFFFF');
    const master = readFileSync(
      `../docs/specs/ui-ux/assets/brand/1694-${variant}-white.svg`,
      'utf8',
    );
    expect(new Set(master.match(/fill="[^"]+"/g))).toEqual(
      new Set(['fill="#FFFFFF"']),
    );
  },
);

test('full-colour and symbol logos ignore the white tone tokens', () => {
  const { container } = render(
    <>
      <Logo variant="stacked" theme="dark" />
      <Logo variant="symbol" tone="white" />
    </>,
  );
  for (const logo of Array.from(container.children) as HTMLElement[])
    expect(logo.style.getPropertyValue('--accent')).toBe('');
});

test('keeps aspect ratio and reserves clear space without shrinking', () => {
  const { container } = render(<Logo size={32} />);
  const svg = screen.getByRole('img');
  expect(
    Number(svg.getAttribute('width')) / Number(svg.getAttribute('height')),
  ).toBeCloseTo(520.84 / 171.546);
  expect(container.firstElementChild).toHaveClass('inline-flex', 'shrink-0');
  expect(
    parseFloat((container.firstElementChild as HTMLElement).style.padding),
  ).toBeGreaterThan(12);
});

test.each([
  ['wordmark', 24, 'wordmark-light'],
  ['stacked', 48, 'stacked-light'],
  ['symbol', 48, 'symbol'],
  ['symbol', 24, 'symbol-small'],
] as const)(
  'preserves approved %s geometry at %d px',
  (variant, size, master) => {
    render(<Logo variant={variant} size={size} />);
    const source = new DOMParser().parseFromString(
      readFileSync(
        `../docs/specs/ui-ux/assets/brand/1694-${master}.svg`,
        'utf8',
      ),
      'image/svg+xml',
    );
    const shapes = (root: ParentNode) =>
      Array.from(root.querySelectorAll('path, rect')).map((shape) =>
        Array.from(shape.attributes)
          .filter((a) => a.name !== 'fill')
          .map((a) => [a.name, a.value]),
      );
    expect(shapes(screen.getByRole('img'))).toEqual(shapes(source));
  },
);

test.each([NaN, Infinity, -Infinity])(
  'invalid size %s falls back to a usable wordmark',
  (size) => {
    render(<Logo size={size} />);
    expect(screen.getByRole('img')).toHaveAttribute('height', '32');
  },
);
