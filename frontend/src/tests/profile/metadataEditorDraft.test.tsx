import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { setDraftOwner } from '@/lib/accountDrafts';
import { createRowId } from '@/lib/createRowId';
import { loadProfileDraft } from '@/lib/profileDraft';

vi.mock('@/components/atoms/modal/ModalWrapper', () => ({
  ModalWrapper: ({ children }) => <div>{children}</div>,
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addSuccessAlert: vi.fn(),
    addErrorAlert: vi.fn(),
  }),
}));
import MetadataEditor from '@/components/atoms/MetadataEditor';

const MAINNET = 1;
let seed = 0;

beforeEach(() => {
  localStorage.clear();
  setDraftOwner('stakeA', MAINNET);
});

test('editing a row in the advanced editor reads as unsaved until Save writes it', async () => {
  const drepId = `drep1editor${++seed}`;
  render(
    <MetadataEditor
      onClose={vi.fn()}
      onSuccessfulSubmit={vi.fn()}
      initialMetadata={[
        { id: createRowId(), key: 'givenName', value: 'Ada' },
        { id: createRowId(), key: 'bio', value: 'Old bio' },
      ]}
      drepId={drepId}
    />,
  );
  fireEvent.change(await screen.findByDisplayValue('Old bio'), {
    target: { value: 'New bio' },
  });
  expect(screen.getByRole('status')).toHaveTextContent('Unsaved changes');

  fireEvent.click(screen.getByText('Save'));
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(/^Saved at /),
  );
  expect(
    (
      await loadProfileDraft({
        stakeAddress: 'stakeA',
        drepId,
        network: MAINNET,
      })
    )?.values.bio,
  ).toBe('New bio');
});
