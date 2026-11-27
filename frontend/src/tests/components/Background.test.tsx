import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Background } from '@/components/atoms/Background';

vi.mock('@/hooks', () => ({ useScreenDimension: () => ({ isMobile: false }) }));

it('marks both decorative background images as empty alternatives', () => {
  const { container } = render(<Background>Page content</Background>);
  const images = container.querySelectorAll('img');
  expect(images).toHaveLength(2);
  for (const image of images) expect(image).toHaveAttribute('alt', '');
});
