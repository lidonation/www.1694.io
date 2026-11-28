import { expect, test, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderUi } from './components/ui/helpers';
import DrepTabGroup from '@/components/atoms/DrepTabGroup';
vi.mock('@/components/atoms/TabGroup', () => ({
  default: ({ tabs }: { tabs: { label: string; path: string }[] }) => (
    <nav aria-label="Profile sections">
      {tabs.map((tab) => (
        <a key={tab.path} href={tab.path}>
          {tab.label}
        </a>
      ))}
    </nav>
  ),
}));
test.each(['drep_always_abstain', 'drep_always_no_confidence'])(
  'automatic %s has precisely the three approved destinations',
  (drepId) => {
    renderUi(<DrepTabGroup drepId={drepId} />);
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(
      ['Profile', 'Timeline', 'Delegators'],
    );
  },
);
