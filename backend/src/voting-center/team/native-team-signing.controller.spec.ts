import { expect, test, vi } from 'vitest';
import type { SignedInRequest } from '../../auth/session-cookie';
import { NativeTeamSigningController } from './native-team-signing.controller';
import { teamVoteBuild } from './team-vote.contract';
const req = {
  headers: { cookie: '__Host-session1694=session' },
  user: { stakeKey: 'actor' },
} as SignedInRequest;
test('binds build, witnesses, submit and status to the authenticated session', async () => {
  const service = {
    build: vi.fn(),
    addWitness: vi.fn(),
    submit: vi.fn(),
    status: vi.fn(),
  };
  const controller = new NativeTeamSigningController(service as never);
  const input = { revision: 3, includeSurvey: false, namedSigners: [] };
  await controller.build(req, 'cold', 'action', input);
  await controller.addWitness(req, 'cold', 'action', 'tx', { witness: 'aa' });
  await controller.submit(req, 'cold', 'action', 'tx');
  await controller.status(req, 'cold', 'action', 'tx');
  const session: unknown = expect.objectContaining({ stakeKey: 'actor' });
  expect(service.build).toHaveBeenCalledWith('cold', session, 'action', input);
  expect(service.addWitness).toHaveBeenCalledWith(
    'cold',
    session,
    'action',
    'tx',
    'aa',
  );
  expect(service.submit).toHaveBeenCalledWith('cold', session, 'action', 'tx');
  expect(service.status).toHaveBeenCalledWith('cold', session, 'action', 'tx');
});
test('build requests cannot supply authority, content, funding or transaction bytes', () => {
  for (const field of [
    'script',
    'rationale',
    'choice',
    'survey',
    'subject',
    'unsignedTx',
    'feeInputs',
  ])
    expect(
      teamVoteBuild.safeParse({ revision: 0, [field]: 'attacker' }).success,
    ).toBe(false);
  expect(teamVoteBuild.parse({ revision: 1 })).toEqual({
    revision: 1,
    includeSurvey: true,
    namedSigners: [],
  });
});
