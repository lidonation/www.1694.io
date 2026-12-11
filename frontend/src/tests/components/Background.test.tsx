import { render, screen } from '@testing-library/react';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { Background } from '@/components/atoms/Background';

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

it('keeps server markup stable and puts mobile placement in CSS variables', () => {
  const { container } = render(
    <Background isReverted opacity={0.4}>
      Page content
    </Background>,
  );
  const [orange, blue] = Array.from(container.querySelectorAll('img'));
  expect(orange).toHaveStyle({ bottom: '200px', right: '450px' });
  expect(blue).toHaveStyle({ top: '400px', left: '400px' });
  expect(orange.style.getPropertyValue('--art-mobile-bottom')).toBe('-150px');
  expect(blue.style.getPropertyValue('--art-mobile-top')).toBe('-150px');
  for (const [image, width, height] of [
    [orange, 1295, 1317],
    [blue, 1218, 882],
  ] as const) {
    expect(image).toHaveClass('shell-background-art');
    expect(image).toHaveStyle({
      opacity: '0.4',
      position: 'fixed',
      zIndex: '-10',
    });
    expect(image).toHaveAttribute('width', String(width));
    expect(image).toHaveAttribute('height', String(height));
  }
});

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
