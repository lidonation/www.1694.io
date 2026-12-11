import 'fake-indexeddb/auto';
import { renderHook, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import * as draftStorage from '@/lib/profileDraft';
import { setDraftOwner } from '@/lib/accountDrafts';
import { saveProfileDraft, profileDraftSnapshot } from '@/lib/profileDraft';
import { useProfileDraft } from '@/hooks/useProfileDraft';

test('mounting a hosting subscriber does not replace an already-reviewed draft snapshot', async () => {
  const scope = {
    stakeAddress: 'review-owner',
    network: 0,
    drepId: 'review-target',
  };
  setDraftOwner(scope.stakeAddress, scope.network);
  const saved = await saveProfileDraft(scope, {
    values: { givenName: 'Ada' },
    baseHash: 'base',
  });
  const load = vi.spyOn(draftStorage, 'loadProfileDraft');
  const first = renderHook(() => useProfileDraft(scope.drepId));
  const hosting = renderHook(() => useProfileDraft(scope.drepId));
  await waitFor(() => expect(hosting.result.current.ready).toBe(true));
  expect(first.result.current.draft).toBe(saved);
  expect(profileDraftSnapshot(scope).draft).toBe(saved);
  expect(load).not.toHaveBeenCalled();
  load.mockRestore();
  hosting.unmount();
  first.unmount();
  setDraftOwner(null, 0);
});
