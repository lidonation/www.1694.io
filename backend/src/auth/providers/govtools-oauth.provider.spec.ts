import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { of, throwError } from 'rxjs';
import { GovtoolsOAuthProvider } from './govtools-oauth.provider';

const credentials = {
  jwt: 'private-access-token',
  refreshToken: 'private-refresh-token',
};

describe('GovTool refresh responses', () => {
  const post = jest.fn();
  const provider = new GovtoolsOAuthProvider(
    { get: () => 'http://govtool.test' } as unknown as ConfigService,
    { post } as unknown as HttpService,
  );
  afterEach(() => jest.restoreAllMocks());
  test('returns the renewed credentials unchanged', async () => {
    post.mockReturnValue(of({ data: credentials }));
    await expect(provider.refreshToken(credentials)).resolves.toEqual(
      credentials,
    );
  });
  test('does not log or throw credentials even if the upstream echoes them', async () => {
    const consoleLog = jest.spyOn(console, 'error').mockImplementation();
    const nestLog = jest.spyOn(Logger, 'error').mockImplementation();
    post.mockReturnValue(
      throwError(() => ({
        message: JSON.stringify(credentials),
        config: { data: credentials },
        response: { status: 401, data: credentials },
      })),
    );
    await expect(provider.refreshToken(credentials)).rejects.toMatchObject({
      message: 'Failed to refresh token',
    });
    expect(nestLog).toHaveBeenCalledTimes(1);
    const output = JSON.stringify([consoleLog.mock.calls, nestLog.mock.calls]);
    expect(output).not.toContain(credentials.jwt);
    expect(output).not.toContain(credentials.refreshToken);
  });
});
