import { NotFoundException } from '@nestjs/common';
import { expect, test, vi } from 'vitest';
import type { SignedInRequest } from '../../auth/session-cookie';
import { NativeTeamSigningController } from './native-team-signing.controller';

const req = {
  headers: { cookie: '__Host-session1694=session' },
  user: { stakeKey: 'actor' },
} as SignedInRequest;
const team = { network: 'preview', role: 'drep', credential: 'canonical' };
const action = `${'ab'.repeat(32)}#0`;
const txId = 'cd'.repeat(32);

test('requires an open action for writes but lets signers inspect expired sessions', async () => {
  const context = vi
    .fn()
    .mockResolvedValue({ team, subject: 'actor', drep: { kind: 'native' } });
  const status = vi.fn().mockResolvedValue({ state: 'expired' });
  const addWitness = vi.fn();
  const assertOpen = vi
    .fn()
    .mockRejectedValue(new NotFoundException('Action closed'));
  const currentTip = vi.fn().mockResolvedValue({ slot: 130 });
  const controller = new NativeTeamSigningController(
    { context } as never,
    { status, addWitness } as never,
    { currentTip } as never,
    { assertOpen } as never,
    { currentSlot: () => Promise.resolve(120) } as never,
  );
  await expect(
    controller.addWitness(req, 'raw', action, txId, { witness: '00' }),
  ).rejects.toMatchObject({ status: 404 });
  expect(assertOpen).toHaveBeenCalledWith(action);
  expect(addWitness).not.toHaveBeenCalled();
  await expect(controller.status(req, 'raw', action, txId)).resolves.toEqual({
    state: 'expired',
  });
  expect(status).toHaveBeenCalledWith(
    { team, subject: 'actor', action, tipSlot: 120 },
    txId,
  );
  // Status polls share the cached tip; only uploads pay for a fresh one.
  expect(currentTip).not.toHaveBeenCalled();
  expect(context).toHaveBeenCalledWith(
    'raw',
    expect.objectContaining({ stakeKey: 'actor' }),
    false,
  );
});

test('uploads are checked against a fresh tip', async () => {
  const addWitness = vi.fn().mockResolvedValue({ state: 'collecting' });
  const controller = new NativeTeamSigningController(
    {
      context: () =>
        Promise.resolve({ team, subject: 'actor', drep: { kind: 'native' } }),
    } as never,
    { addWitness } as never,
    { currentTip: () => Promise.resolve({ slot: 130 }) } as never,
    { assertOpen: () => Promise.resolve() } as never,
    { currentSlot: () => Promise.resolve(120) } as never,
  );
  await expect(
    controller.addWitness(req, 'raw', action, txId, { witness: '00' }),
  ).resolves.toEqual({ state: 'collecting' });
  expect(addWitness).toHaveBeenCalledWith(
    { team, subject: 'actor', action, tipSlot: 130 },
    txId,
    '00',
  );
});
