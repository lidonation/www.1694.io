import { render, screen } from '@testing-library/react';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { Background } from '@/components/atoms/Background';

const viewport = vi.hoisted(() => ({ isMobile: false }));
vi.mock('@/hooks', () => ({ useScreenDimension: () => viewport }));

afterEach(() => {
  viewport.isMobile = false;
});

it('delivers responsive modern artwork without requesting the original PNGs', () => {
  const { container } = render(<Background>Page content</Background>);
  expect(screen.getByText('Page content')).toBeInTheDocument();
  const pictures = container.querySelectorAll('picture');
  expect(pictures).toHaveLength(2);
  for (const picture of pictures) {
    const source = picture.querySelector('source')!;
    const image = picture.querySelector('img')!;
    expect(source).toHaveAttribute('type', 'image/avif');
    expect(source.srcset).toMatch(/600\.avif 600w,.*\.avif \d+w/);
    expect(image.srcset).toMatch(/600\.webp 600w,.*\.webp \d+w/);
    expect(image).toHaveAttribute('alt', '');
    expect(image).toHaveAttribute('decoding', 'async');
    expect(image).toHaveAttribute('fetchpriority', 'low');
    expect(image.getAttribute('src')).toMatch(/\.webp$/);
    expect(source.sizes).toBe(image.sizes);
    expect(image.sizes).toMatch(/^\(max-width: 767px\) 600px, \d+px$/);
  }
  expect(container.innerHTML).not.toContain('.png');
});

it.each([false, true])(
  'preserves placement and opacity (mobile=%s)',
  (isMobile) => {
    viewport.isMobile = isMobile;
    const { container } = render(
      <Background isReverted opacity={0.4}>
        Page content
      </Background>,
    );
    const [orange, blue] = Array.from(container.querySelectorAll('img'));
    expect(orange).toHaveStyle({
      bottom: isMobile ? '-150px' : '200px',
      right: isMobile ? '-250px' : '450px',
    });
    expect(blue).toHaveStyle({
      top: isMobile ? '-150px' : '400px',
      left: isMobile ? '-250px' : '400px',
    });
    for (const [image, width, height] of [
      [orange, 1295, 1317],
      [blue, 1218, 882],
    ] as const) {
      expect(image).toHaveStyle({
        opacity: '0.4',
        position: 'fixed',
        zIndex: '-10',
      });
      expect(image).toHaveAttribute('width', String(isMobile ? 600 : width));
      expect(image).toHaveAttribute('height', String(isMobile ? 600 : height));
    }
  },
);

it('keeps even the largest fallback pair below half the original transfer', () => {
  for (const extension of ['avif', 'webp']) {
    const bytes = ['bgorange', 'bgblue'].reduce(
      (sum, name) =>
        sum +
        statSync(
          resolve(__dirname, '../../../public/img', `${name}.${extension}`),
        ).size,
      0,
    );
    expect(bytes).toBeLessThan(2_088_103 / 2);
  }
});
