import { StrictMode } from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { useProfilePicturePreview } from '@/hooks/useProfilePicturePreview';
function Preview({ picture }: { picture: unknown }) {
  return <output>{useProfilePicturePreview(picture)}</output>;
}
afterEach(() => vi.restoreAllMocks());
test('Strict Mode leaves the rendered blob URL live and releases every URL on unmount', () => {
  let number = 0;
  const active = new Set<string>();
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    const url = `blob:preview-${++number}`;
    active.add(url);
    return url;
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
    active.delete(url);
  });
  const picture = new File(['png'], 'p.png', { type: 'image/png' });
  const view = render(
    <StrictMode>
      <Preview picture={picture} />
    </StrictMode>,
  );
  expect(active.has(screen.getByRole('status').textContent)).toBe(true);
  expect(active.size).toBe(1);
  const next = new File(['next'], 'next.png', { type: 'image/png' });
  view.rerender(
    <StrictMode>
      <Preview picture={next} />
    </StrictMode>,
  );
  expect(active.has(screen.getByRole('status').textContent)).toBe(true);
  expect(active.size).toBe(1);
  view.unmount();
  expect(active.size).toBe(0);
});
test('published URLs render without creating a local resource', () => {
  const create = vi.spyOn(URL, 'createObjectURL');
  render(<Preview picture="https://example.org/profile.png" />);
  expect(screen.getByRole('status')).toHaveTextContent(
    'https://example.org/profile.png',
  );
  expect(create).not.toHaveBeenCalled();
});
