import { beforeEach, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useClaimProfile } from '@/hooks/useClaimProfile';
import { useClaimProof } from '@/hooks/useClaimProof';
import { usePostNewDrepMutation } from '@/hooks/usePostNewDRepMutation';

vi.mock('@/hooks/useClaimProof', () => ({ useClaimProof: vi.fn() }));
vi.mock('@/hooks/usePostNewDRepMutation', () => ({
  usePostNewDrepMutation: vi.fn(),
}));
vi.mock('@/lib', () => ({
  convertDrepPhraseToCIP105: (value: string) => `cip105:${value}`,
}));

const proof = {
  challengeId: '00000000-0000-4000-8000-000000000000',
  kind: 'message' as const,
  key: 'a401',
  signature: '8458',
};
const getProof = vi.fn();
const save = vi.fn();
const claim = (offline?: boolean) =>
  renderHook(() => useClaimProfile()).result.current('drep1claim', offline);

beforeEach(() => {
  vi.clearAllMocks();
  getProof.mockResolvedValue(proof);
  save.mockResolvedValue({ insertedDrep: { raw: [{ id: 1 }] } });
  vi.mocked(useClaimProof).mockReturnValue(getProof);
  vi.mocked(usePostNewDrepMutation).mockReturnValue({
    mutateAsync: save,
  } as never);
});

it('posts only the CIP-105 DRep and its fresh proof; the session names the claimant', async () => {
  await expect(claim()).resolves.toEqual({
    insertedDrep: { raw: [{ id: 1 }] },
  });
  expect(getProof).toHaveBeenCalledWith('cip105:drep1claim', false);
  expect(save).toHaveBeenCalledWith({
    claim: { drep_bech32: 'cip105:drep1claim', claimProof: proof },
  });
});

it('claims nothing when the DRep key proof fails', async () => {
  getProof.mockRejectedValue(new Error('rejected'));
  await expect(claim(true)).rejects.toThrow('rejected');
  expect(save).not.toHaveBeenCalled();
});
