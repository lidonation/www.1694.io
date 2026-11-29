import 'fake-indexeddb/auto';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { setDraftOwner } from '@/lib/accountDrafts';
import { loadProfileDraft } from '@/lib/profileDraft';
import { renderUi, expectNoAxeViolations } from '../components/ui/helpers';
import MetadataEditor from '@/components/atoms/MetadataEditor';
const s = vi.hoisted(() => ({ seed: 0, network: vi.fn(), wallet: vi.fn() }));
vi.mock('@/hooks/useUnsavedChanges', () => ({
  useUnsavedChanges: () => ({ markSaved: vi.fn() }),
}));
vi.mock('@/lib/profileLimits', async (original) => ({
  ...(await original<typeof import('@/lib/profileLimits')>()),
  getProfileLimits: async () => ({
    ...(await import('../../../../backend/src/common/profile-limits'))
      .PROFILE_LIMITS,
  }),
}));
vi.mock('@/services/requests/postAttachmentToIPFS', () => ({
  postAddAttachmentToIPFS: s.network,
}));
const agent = createAgent();
beforeEach(() => {
  localStorage.clear();
  setDraftOwner('stakeA', 0);
  s.seed++;
  vi.clearAllMocks();
});
const mount = () =>
  renderUi(
    <MetadataEditor
      onClose={vi.fn()}
      onSuccessfulSubmit={vi.fn()}
      initialDocument={{
        body: { givenName: 'Ada', bio: 'Old bio', nested: { a: [true, 2] } },
      }}
      drepId={`drep1editor${s.seed}`}
    />,
  );
test('raw editor preserves nested JSON through a local draft, with no upload', async () => {
  const { container } = mount();
  const input = await screen.findByRole('textbox', {
    name: 'JSON-LD document',
  });
  const document = JSON.parse((input as HTMLTextAreaElement).value);
  document.body.bio = 'New bio';
  fireEvent.change(input, { target: { value: JSON.stringify(document) } });
  expect(screen.getByText('Unsaved changes')).toBeVisible();
  await expectNoAxeViolations(container);
  fireEvent.click(
    screen.getByRole('button', { name: 'Apply JSON-LD changes' }),
  );
  await waitFor(() => expect(screen.getByText(/^Saved at /)).toBeVisible());
  expect(
    (
      await loadProfileDraft({
        stakeAddress: 'stakeA',
        drepId: `drep1editor${s.seed}`,
        network: 0,
      })
    )?.values,
  ).toEqual({ givenName: 'Ada', bio: 'New bio', nested: { a: [true, 2] } });
  expect(s.network).not.toHaveBeenCalled();
});
test('invalid JSON/schema stays open, announces line/field and moves focus; agent can find the editor', async () => {
  mount();
  const input = await screen.findByRole('textbox', {
    name: 'JSON-LD document',
  });
  const entries = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const entry of entries) expect(entry.label).toBeTruthy();
  expect(entries.some((entry) => entry.label === 'JSON-LD document')).toBe(
    true,
  );
  const result = await agent.act({
    steps: [
      { ref: 'JSON-LD document', action: 'setValue', args: ['{\n"body": }'] },
    ],
  });
  expect(result.ok, result.error?.message).toBe(true);
  fireEvent.click(
    screen.getByRole('button', { name: 'Apply JSON-LD changes' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(/line 2/);
  await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
  fireEvent.change(input, { target: { value: '{"body":{"givenName":5}}' } });
  fireEvent.click(
    screen.getByRole('button', { name: 'Apply JSON-LD changes' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('body.givenName');
  expect(
    await loadProfileDraft({
      stakeAddress: 'stakeA',
      drepId: `drep1editor${s.seed}`,
      network: 0,
    }),
  ).toBeNull();
});

test('an unexpected apply failure keeps the current JSON and gives a focused recovery error', async () => {
  const { ProfileJsonLdEditor } =
    await import('@/components/atoms/ProfileJsonLdEditor');
  const { PROFILE_LIMITS } =
    await import('../../../../backend/src/common/profile-limits');
  const { profileMetadataDocument } =
    await import('@/lib/profileMetadataMerge');
  renderUi(
    <ProfileJsonLdEditor
      document={profileMetadataDocument({ givenName: 'Ada' })}
      limits={{
        ...PROFILE_LIMITS,
        imageMimeTypes: [...PROFILE_LIMITS.imageMimeTypes],
        urlSchemes: [...PROFILE_LIMITS.urlSchemes],
      }}
      network={0}
      onApply={async () => {
        throw new Error('write failed');
      }}
      onCancel={vi.fn()}
      onDirty={vi.fn()}
    />,
  );
  const input = screen.getByRole('textbox', { name: 'JSON-LD document' });
  const text = (input as HTMLTextAreaElement).value;
  fireEvent.click(
    screen.getByRole('button', { name: 'Apply JSON-LD changes' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('Saving failed');
  await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
  expect(input).toHaveValue(text);
});
