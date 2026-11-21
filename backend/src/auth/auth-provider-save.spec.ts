import { Test } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { AuthService } from './auth.service';
import { OAuthRepository } from '../repository/voltaire/oAuth.repository';
import { OAuthProviderType } from '../entities/oauth.entity';

describe('Stored provider save failure', () => {
  afterEach(() => jest.restoreAllMocks());
  test('does not expose query parameters or credentials in logs or response', async () => {
    const accessToken = 'private-access-token';
    const refreshToken = 'private-refresh-token';
    const failure = new QueryFailedError(
      'INSERT INTO oauth VALUES ($1, $2)',
      [accessToken, refreshToken],
      new Error(`bad value ${accessToken}`),
    );
    expect(JSON.stringify(failure)).toContain(refreshToken);
    const module = await Test.createTestingModule({ providers: [AuthService] })
      .useMocker((dependency) =>
        dependency === OAuthRepository
          ? {
              findByProviderAndStakeKey: jest.fn().mockResolvedValue(null),
              createOAuth: jest.fn().mockRejectedValue(failure),
            }
          : {},
      )
      .compile();
    const consoleLog = jest.spyOn(console, 'error').mockImplementation();
    const nestLog = jest.spyOn(Logger, 'error').mockImplementation();
    await expect(
      module.get(AuthService).addOAuthProvider({
        provider: OAuthProviderType.GOVTOOLS,
        stakeKeyBech32: 'stake_test',
        accessToken,
        refreshToken,
      }),
    ).rejects.toMatchObject({ message: 'Error adding OAuth provider' });
    const output = JSON.stringify([consoleLog.mock.calls, nestLog.mock.calls]);
    expect(output).not.toContain(accessToken);
    expect(output).not.toContain(refreshToken);
    await module.close();
  });
});
