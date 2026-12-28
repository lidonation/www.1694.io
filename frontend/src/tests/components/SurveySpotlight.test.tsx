import { act, screen, fireEvent } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import {
  SurveySpotlight,
  spotlightRows,
} from '@/components/home/SurveySpotlight';
import { getSurveys } from '@/services/requests/surveys';
import type { SurveyListRow } from '@/services/requests/surveys.contract';
import { renderUi } from './ui/helpers';
vi.mock('@/services/requests/surveys', () => ({ getSurveys: vi.fn() }));
vi.mock('@/navigation', () => ({
  Link: ({
    href,
    children,
    'aria-label': label,
  }: React.ComponentProps<'a'>) => (
    <a href={href} aria-label={label}>
      {children}
    </a>
  ),
}));
const row: SurveyListRow = {
  tx_hash: 'a'.repeat(64),
  survey_index: 2,
  title: 'Priorities',
  status: 'open',
  valid: true,
  source: 'cip179',
  eligible_roles: null,
  end_epoch: 800,
  spec_version: 1,
  submission_mode: null,
  linked_actions: [],
};
const other = { ...row, survey_index: 3, title: 'DRep updates' };
test('shuffles eligible surveys without changing the source or repeating entries', () => {
  const rows = [
    row,
    other,
    { ...row, valid: false },
    { ...row, status: 'closed' as const },
    { ...row, closes_at: 1 },
    { ...row, final: true },
  ];
  expect(spotlightRows(rows, () => 0)).toEqual([other, row]);
  expect(spotlightRows(rows, () => 0.99)).toEqual([row, other]);
});
async function mount(data: SurveyListRow[] | null) {
  vi.mocked(getSurveys).mockResolvedValueOnce(
    data
      ? { kind: 'ok', data: { data, next_cursor: null } }
      : { kind: 'unavailable' },
  );
  await act(async () => {
    renderUi(<SurveySpotlight />);
    await vi.dynamicImportSettled();
  });
}
test('omits empty and unavailable results', async () => {
  await mount([]);
  await mount(null);
  expect(screen.queryByText(/Open surveys/)).toBeNull();
});
test('one open survey has a direct link and no rotation controls', async () => {
  await mount([row]);
  expect(getSurveys).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'open', mine: false }),
    expect.anything(),
  );
  expect(screen.getByText('Priorities')).toBeVisible();
  expect(
    screen.getByRole('link', { name: /Take survey.*Priorities/ }),
  ).toHaveAttribute('href', `/cardano-governance-surveys/${row.tx_hash}/2`);
  expect(screen.queryByRole('button')).toBeNull();
});
test('drops closed surveys and hides the spotlight after the last deadline', async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(0);
    await mount([
      { ...row, closes_at: 1 },
      { ...other, closes_at: 2 },
    ]);
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByText('Priorities')).toBeNull();
    expect(screen.getByText('DRep updates')).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByRole('link')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
test('multiple surveys autoplay with pause and navigation', async () => {
  await mount([row, other]);
  expect(screen.getByRole('button', { name: 'Next survey' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  expect(screen.getByRole('button', { name: 'Play' })).toBeVisible();
});
