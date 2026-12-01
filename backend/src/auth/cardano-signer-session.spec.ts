import { beforeEach, expect, it, vi } from 'vitest';
import { HttpException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { LoginMethod, type JwtPayload } from './auth.dto';
import type { JwtSignOptions } from '@nestjs/jwt';
const jwt = {
  signAsync: vi.fn<
    (payload: JwtPayload, options: JwtSignOptions) => Promise<string>
  >(() => Promise.resolve('session')),
};
const repository = {
  findByStakeKeyAndSignatureKey: vi.fn(),
  createSignature: vi.fn(),
};
const drep = { checkDRepClaimStatus: vi.fn(() => Promise.resolve(null)) };
const queue = { addToQueue: vi.fn() };
const signer = { verifyAndConsume: vi.fn() };
const makeService = () =>
  new AuthService(
    ...([
      jwt,
      repository,
      drep,
      {},
      {},
      queue,
      signer,
    ] as unknown as ConstructorParameters<typeof AuthService>),
  );
const input = {
  stakeKey: 'stake_test1test',
  signature: '84',
  signatureKey: 'a4',
  method: LoginMethod.CARDANO_SIGNER,
  challengeId: '21ad55eb-5d15-4ae3-a447-35451321e033',
};
beforeEach(() => {
  vi.clearAllMocks();
  repository.findByStakeKeyAndSignatureKey.mockResolvedValue({ id: 42 });
  signer.verifyAndConsume.mockResolvedValue(input.stakeKey);
});
it('creates the existing JWT session only after verified proof and persisted identity', async () => {
  const result = await makeService().unifiedLogin(input);
  expect(signer.verifyAndConsume).toHaveBeenCalledWith(input);
  expect(jwt.signAsync).toHaveBeenCalledWith(
    expect.objectContaining({ sub: 42, stakeKey: input.stakeKey }),
    expect.anything(),
  );
  expect(result.access_token).toBe('session');
  const payload = jwt.signAsync.mock.calls[0][0] as {
    iat: number;
    loginMethod: string;
  };
  expect(payload.loginMethod).toBe(LoginMethod.CARDANO_SIGNER);
  expect(jwt.signAsync).toHaveBeenCalledWith(
    expect.objectContaining({ ...payload, jti: expect.any(String) }),
    { expiresIn: 86400 },
  );
  expect(result.session).toEqual({
    stakeKey: input.stakeKey,
    loginMethod: LoginMethod.CARDANO_SIGNER,
    expiresAt: new Date((payload.iat + 86400) * 1000).toISOString(),
  });
  expect(repository.createSignature).not.toHaveBeenCalled();
});
it('persists a new verified identity before JWT signing', async () => {
  repository.findByStakeKeyAndSignatureKey
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ id: 43 });
  await makeService().unifiedLogin(input);
  expect(repository.createSignature).toHaveBeenCalledWith(
    expect.objectContaining({
      stakeKey: input.stakeKey,
      type: 'cardano_signer',
    }),
  );
  expect(jwt.signAsync).toHaveBeenCalledWith(
    expect.objectContaining({ sub: 43 }),
    expect.anything(),
  );
});
it('preserves protocol errors and never signs a JWT after rejected verification', async () => {
  signer.verifyAndConsume.mockRejectedValueOnce(
    new HttpException({ code: 'challenge_expired' }, 401),
  );
  await expect(makeService().unifiedLogin(input)).rejects.toMatchObject({
    response: { code: 'challenge_expired' },
  });
  expect(jwt.signAsync).not.toHaveBeenCalled();
  expect(repository.createSignature).not.toHaveBeenCalled();
});
it('retires login-file authentication even when the old signature is otherwise valid', async () => {
  await expect(
    makeService().unifiedLogin({ ...input, method: LoginMethod.LOGIN_FILE }),
  ).rejects.toMatchObject({ response: { code: 'login_file_retired' } });
  expect(jwt.signAsync).not.toHaveBeenCalled();
  expect(signer.verifyAndConsume).not.toHaveBeenCalled();
});
it('issues the session for the verified canonical address, not the submitted spelling', async () => {
  await makeService().unifiedLogin({
    ...input,
    stakeKey: input.stakeKey.toUpperCase(),
  });
  expect(repository.findByStakeKeyAndSignatureKey).toHaveBeenCalledWith(
    input.stakeKey,
    input.signatureKey,
  );
  expect(jwt.signAsync).toHaveBeenCalledWith(
    expect.objectContaining({ stakeKey: input.stakeKey }),
    expect.anything(),
  );
});
