import { expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { LoginMethod } from './auth.dto';

it('retires browser-wallet sign-in requests that do not carry a challenge', async () => {
  const signAsync = vi.fn();
  const verifyBrowserWallet = vi.fn();
  const service = new AuthService(
    ...([
      { signAsync },
      {},
      {},
      {},
      { verifyBrowserWallet },
    ] as unknown as ConstructorParameters<typeof AuthService>),
  );
  await expect(
    service.unifiedLogin({
      method: LoginMethod.HOT_WALLET,
      stakeKey: 'stake_test1placeholder',
      signature: '84',
      signatureKey: 'a4',
    }),
  ).rejects.toMatchObject({ response: { code: 'login_method_retired' } });
  expect(verifyBrowserWallet).not.toHaveBeenCalled();
  expect(signAsync).not.toHaveBeenCalled();
});
