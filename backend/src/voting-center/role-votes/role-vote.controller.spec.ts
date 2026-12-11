import type { Request, Response } from 'express';
import { expect, it, vi } from 'vitest';
import { roleVoteSignatureRequest } from './role-vote.contract';
import { RoleVoteController } from './role-vote.controller';

it('downloads the kept transaction as the cardano-cli text envelope', async () => {
  const envelope = {
    type: 'Tx ConwayEra',
    description: 'Ledger Cddl Format',
    cborHex: '84',
  };
  const votes = {
    read: vi
      .fn()
      .mockResolvedValue({ file: { name: 'vote-abcdef01.json', envelope } }),
  };
  const response = { attachment: vi.fn() };
  const controller = new RoleVoteController(votes as never);
  await expect(
    controller.file(
      'ab'.repeat(32),
      {} as Request,
      response as unknown as Response,
    ),
  ).resolves.toBe(envelope);
  expect(response.attachment).toHaveBeenCalledWith('vote-abcdef01.json');
});

it('accepts only a well-formed signature or witness, for a named credential', () => {
  const signer = {
    credential: 'pool1fixture',
    method: 'cardano-signer',
    signature: 'AB'.repeat(64),
    publicKey: 'cd'.repeat(32),
  };
  expect(roleVoteSignatureRequest.parse(signer)).toMatchObject({
    signature: 'ab'.repeat(64),
  });
  for (const bad of [
    { ...signer, signature: 'ab'.repeat(63) },
    { ...signer, publicKey: 'zz'.repeat(32) },
    { ...signer, credential: undefined },
    { ...signer, method: 'wallet' },
    { credential: 'pool1fixture', method: 'cardano-cli', witness: '' },
  ])
    expect(roleVoteSignatureRequest.safeParse(bad).success).toBe(false);
  expect(
    roleVoteSignatureRequest.safeParse({
      credential: 'pool1fixture',
      method: 'cardano-cli',
      witness: '{"type":"TxWitness ConwayEra"}',
    }).success,
  ).toBe(true);
});
