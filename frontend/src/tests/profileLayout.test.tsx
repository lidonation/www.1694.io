import { expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import Layout from '@/app/[locale]/dreps/[drepid]/layout';
const m = vi.hoisted(() => ({
  drep: { drep_id: 2, type: 'drep', view: 'drep1test', has_script: false },
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useParams: () => ({ drepid: 'drep1test' }),
}));
vi.mock('next-intl', () => ({ useLocale: () => 'en' }));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: () => ({ dRep: m.drep }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ state: 'owner-claimed' }),
}));
vi.mock('@/components/atoms/DrepProfileBar', () => ({
  default: () => <button>Edit owner profile</button>,
}));
vi.mock('@/components/atoms/DrepTabGroup', () => ({ default: () => null }));
vi.mock('@/components/molecules/BreadCrumbs', () => ({ default: () => null }));
vi.mock('@/app/[locale]/dreps/[drepid]/not-found', () => ({
  default: () => null,
}));
vi.mock('@/app/[locale]/error', () => ({ default: () => null }));
test.each(['scripted', 'voting_option'])(
  'the layout does not independently expose an owner bar for %s',
  (type) => {
    m.drep = { ...m.drep, type };
    render(
      <Layout>
        <p>Public profile</p>
      </Layout>,
    );
    expect(screen.getByText('Public profile')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Edit owner profile' }),
    ).not.toBeInTheDocument();
  },
);
