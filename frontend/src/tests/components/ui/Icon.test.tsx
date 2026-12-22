import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { Icon } from '@/components/ui/Icon';
import type { IconName, IconProps } from '@/components/ui/icon.types';

test('meaningful icons expose their label as an image name', () => {
  render(<Icon name="info" size={20} label="About these amounts" />);
  expect(
    screen.getByRole('img', { name: 'About these amounts' }),
  ).not.toHaveAttribute('aria-hidden', 'true');
});

test.each([undefined, '', '   '])(
  'decorative icons are hidden (%s)',
  (label) => {
    const { container } = render(<Icon name="x" size={16} label={label} />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(container.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(container.querySelector('svg')).toHaveAttribute(
      'focusable',
      'false',
    );
  },
);

test.each([16, 20, 24] as const)(
  'keeps the %d px size and Lucide defaults',
  (size) => {
    const { container } = render(<Icon name="search" size={size} />);
    const icon = container.querySelector('svg');
    expect(icon).toHaveAttribute('width', String(size));
    expect(icon).toHaveAttribute('height', String(size));
    expect(icon).toHaveAttribute('stroke', 'currentColor');
    expect(icon).toHaveAttribute('stroke-width', '2');
    expect(icon).toHaveAttribute('fill', 'none');
    expect(icon).toHaveClass('shrink-0');
  },
);

test.each([
  'bell',
  'house',
  'languages',
  'menu',
  'monitor',
  'moon',
  'sun',
  'wallet',
  'arrow-down',
  'arrow-right',
  'arrow-up',
  'arrow-up-right',
  'check',
  'copy',
  'chevron-down',
  'chevron-left',
  'chevron-right',
  'circle',
  'circle-alert',
  'circle-check',
  'circle-x',
  'heart',
  'image',
  'info',
  'loader-circle',
  'lock',
  'message-circle',
  'rocket',
  'search',
  'thumbs-down',
  'thumbs-up',
  'settings',
  'triangle-alert',
  'x',
  'activity',
  'book-open',
  'building',
  'chart-column',
  'chart-line',
  'chart-pie',
  'clipboard-list',
  'history',
  'landmark',
  'lightbulb',
  'link',
  'map',
  'network',
  'notebook-pen',
  'scroll-text',
  'share-2',
  'user-plus',
  'vote',
] satisfies IconName[])('renders the registered %s symbol', (name) => {
  const { container } = render(<Icon name={name} size={24} label={name} />);
  expect(screen.getByRole('img', { name })).toHaveAttribute(
    'viewBox',
    '0 0 24 24',
  );
  expect(container.querySelector('svg')?.children.length).toBeGreaterThan(0);
});

test('does not forward runtime styling overrides', () => {
  const extra = {
    color: 'red',
    strokeWidth: 8,
    style: { width: 99 },
    className: 'w-full',
  };
  const { container } = render(<Icon name="info" size={20} {...extra} />);
  const icon = container.querySelector('svg');
  expect(icon).toHaveAttribute('stroke', 'currentColor');
  expect(icon).toHaveAttribute('stroke-width', '2');
  expect(icon).not.toHaveAttribute('style');
  expect(icon).not.toHaveClass('w-full');
});

const invalidSize: IconProps = {
  name: 'info',
  // @ts-expect-error 18 px is explicitly excluded by the design decision.
  size: 18,
};
const invalidName: IconProps = {
  // @ts-expect-error Only registered names can be imported into the bundle.
  name: 'not-an-icon',
  size: 20,
};
const invalidColor: IconProps = {
  name: 'info',
  size: 20,
  // @ts-expect-error Colour comes from the parent, not a prop.
  color: 'red',
};
void [invalidSize, invalidName, invalidColor];
