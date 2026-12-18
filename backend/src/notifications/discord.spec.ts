import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { discordConfig, exchangeDiscordCode } from './discord';

const complete = {
  NOTIFICATION_DISCORD_CLIENT_ID: '123456789012345678',
  NOTIFICATION_DISCORD_CLIENT_SECRET: 'unit-test-client-secret',
  NOTIFICATION_DISCORD_BOT_TOKEN: 'unit-test-not-a-real-token',
  NOTIFICATION_DISCORD_REDIRECT_URI:
    'https://api.example.test/voting-center/discord/callback',
};

afterEach(() => vi.unstubAllGlobals());

describe('discordConfig', () => {
  it('needs every setting and a well-formed client ID, redirect and invite', () => {
    expect(discordConfig(new ConfigService(complete))).toMatchObject({
      clientId: complete.NOTIFICATION_DISCORD_CLIENT_ID,
    });
    for (const key of Object.keys(complete))
      expect(
        discordConfig(new ConfigService({ ...complete, [key]: '' })),
      ).toBeNull();
    for (const override of [
      { NOTIFICATION_DISCORD_CLIENT_ID: 'not-a-snowflake' },
      { NOTIFICATION_DISCORD_REDIRECT_URI: 'http://api.example.test/cb' },
      { NOTIFICATION_DISCORD_INVITE_URL: 'https://evil.example/invite' },
    ])
      expect(
        discordConfig(new ConfigService({ ...complete, ...override })),
      ).toBeNull();
  });
});

describe('exchangeDiscordCode', () => {
  const discord = discordConfig(new ConfigService(complete));

  it('refuses a grant without the identify scope and still never throws', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ access_token: 't', scope: 'email' })),
        ),
      ),
    );
    expect(await exchangeDiscordCode(discord, 'code')).toBeNull();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
    expect(await exchangeDiscordCode(discord, 'code')).toBeNull();
  });
});
