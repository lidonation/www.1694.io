import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { renderUi } from '../components/ui/helpers';
import ProfileLayout from '@/app/[locale]/dreps/[drepid]/layout';

vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ state: 'visitor' }),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useParams: () => ({ drepid: 'drep1opened' }),
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: () => ({ dRep: { drep_id: 42 } }),
}));
vi.mock('@/hooks', () => ({
  useScreenDimension: () => ({ isMobile: false, screenWidth: 1280 }),
}));
vi.mock('@/components/atoms/DrepTabGroup', () => ({ default: () => null }));

const storageKey = '1694.directoryReturn';
const record = (drepId: string) =>
  sessionStorage.setItem(
    storageKey,
    JSON.stringify({ search: '?s=ada&page=2', drepId, scrollY: 300 }),
  );
const listLink = () => {
  renderUi(
    <ProfileLayout>
      <p>Profile</p>
    </ProfileLayout>,
  );
  return screen.getByRole('link', { name: 'DReps List' });
};

beforeEach(() => sessionStorage.clear());

test('a profile opened from the directory in this tab links back to the list address that was left', () => {
  record('drep1opened');
  const link = listLink();
  expect(link).toHaveAttribute('href', '/en/dreps/list?s=ada&page=2');

  // A new-tab click starts that tab clean; following the link here restores.
  fireEvent.click(link, { metaKey: true });
  expect(
    JSON.parse(sessionStorage.getItem(storageKey)!).pending,
  ).toBeUndefined();
  fireEvent.click(link);
  expect(JSON.parse(sessionStorage.getItem(storageKey)!)).toMatchObject({
    pending: true,
    drepId: 'drep1opened',
  });
});

test.each([
  ['nothing recorded (a shared link)', undefined],
  ['a different DRep recorded', 'drep1another'],
])('with %s the breadcrumb goes to the plain list', (_name, recorded) => {
  if (recorded) record(recorded);
  const link = listLink();
  expect(link).toHaveAttribute('href', '/en/dreps/list');
  fireEvent.click(link);
  expect(sessionStorage.getItem(storageKey) ?? '').not.toContain('pending');
});
