import { fireEvent, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { render } from '@testing-library/react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { DRepAvatar } from '@/components/dreps/DRepAvatar';
import { drepPictureSrc } from '@/lib/drepListIdentity';
import { getDRepMetadata } from '@/services/requests/getDRepMetadata';
import en from '../../../../messages/en.json';

vi.mock('@/services/requests/getDRepMetadata', () => ({
  getDRepMetadata: vi.fn(),
}));

afterEach(() => vi.mocked(getDRepMetadata).mockReset());

function renderAvatar(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en}>
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

test('loads a metadata picture through the media proxy with an accessible name', () => {
  renderAvatar(
    <DRepAvatar name="Ada Lovelace" contentUrl="ipfs://bafyabc/pic.png" />,
  );
  const img = screen.getByRole('img', { name: 'Ada Lovelace profile picture' });
  expect(img.getAttribute('src')).toContain('/dreps/media?assetUrl=');
  expect(img.getAttribute('src')).toContain(
    encodeURIComponent('ipfs://bafyabc/pic.png'),
  );
});

test('falls back to initials when the picture fails to load', () => {
  renderAvatar(
    <DRepAvatar name="Ada Lovelace" contentUrl="https://example.org/a.png" />,
  );
  fireEvent.error(
    screen.getByRole('img', { name: 'Ada Lovelace profile picture' }),
  );
  expect(
    screen.getByRole('img', { name: 'Ada Lovelace initials' }),
  ).toHaveTextContent('AL');
});

test.each([
  'javascript:alert(1)',
  'https://user:pass@example.org/a.png',
  'file:///etc/passwd',
  '   ',
])('refuses an unsafe or empty picture URL: %s', (contentUrl) => {
  expect(drepPictureSrc(contentUrl)).toBeUndefined();
  renderAvatar(<DRepAvatar name="Ada Lovelace" contentUrl={contentUrl} />);
  expect(
    screen.getByRole('img', { name: 'Ada Lovelace initials' }),
  ).toBeInTheDocument();
});

test('is hidden from assistive tech when the name is shown next to it', () => {
  const { container } = renderAvatar(
    <DRepAvatar name="Ada Lovelace" contentUrl="ipfs://bafyabc" decorative />,
  );
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(container.querySelector('[data-drep-avatar]')).toHaveAttribute(
    'aria-hidden',
    'true',
  );
});

test('looks up the picture by DRep id when the caller has none', async () => {
  vi.mocked(getDRepMetadata).mockResolvedValue({
    body: { image: { contentUrl: 'ipfs://bafylookup' } },
  });
  renderAvatar(<DRepAvatar name="Ada Lovelace" drepId="drep1abc" />);
  await waitFor(() =>
    expect(
      screen
        .getByRole('img', { name: 'Ada Lovelace profile picture' })
        .getAttribute('src'),
    ).toContain(encodeURIComponent('ipfs://bafylookup')),
  );
  expect(getDRepMetadata).toHaveBeenCalledTimes(1);
});

test('shows a local preview as is, without the proxy', () => {
  renderAvatar(
    <DRepAvatar name="Ada Lovelace" src="blob:http://localhost/123" />,
  );
  expect(
    screen.getByRole('img', { name: 'Ada Lovelace profile picture' }),
  ).toHaveAttribute('src', 'blob:http://localhost/123');
});

const root = join(__dirname, '../../..');
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === 'tests' ? [] : files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

test('every DRep picture and initials on screen comes from DRepAvatar', () => {
  const owners = new Set([
    'components/dreps/DRepAvatar.tsx',
    'lib/drepListIdentity.ts',
  ]);
  const offenders = [
    ...files(join(root, 'components')),
    ...files(join(root, 'app')),
  ]
    .map((path) => [relative(root, path), readFileSync(path, 'utf8')] as const)
    .filter(([path]) => !owners.has(path))
    .filter(([, text]) =>
      /dreps\/media|drepMediaUrl|drepPictureSrc|drepInitials|DRepAvatarCard|DRepLogo/.test(
        text,
      ),
    )
    .map(([path]) => path);
  expect(offenders).toEqual([]);
});

test('names a nameless upload preview with the given alt text', () => {
  renderAvatar(
    <DRepAvatar
      src="blob:http://localhost/preview"
      alt="Selected profile picture"
    />,
  );
  expect(
    screen.getByRole('img', { name: 'Selected profile picture' }),
  ).toHaveAttribute('src', 'blob:http://localhost/preview');
});
