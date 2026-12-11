import { bech32 } from 'bech32';
import { ConfigService } from '@nestjs/config';
import type { HttpService } from '@nestjs/axios';
import type { JwtService } from '@nestjs/jwt';
import type { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GovtoolSessionService } from './govtool-session.service';

const hash = Buffer.alloc(28, 7);
const legacy = bech32.encode('drep', bech32.toWords(hash));
const canonical = bech32.encode(
  'drep',
  bech32.toWords(Buffer.concat([Buffer.from([0x22]), hash])),
);

function owner(read: () => Promise<unknown>) {
  const chain = { readGatewayDrepProfile: vi.fn(read) };
  const service = new GovtoolSessionService(
    {} as DataSource,
    {} as HttpService,
    new ConfigService({
      GOVTOOL_SESSION_ENCRYPTION_KEY: '09'.repeat(32),
      PDF_BASE_URL: 'https://govtool.example',
    }),
    {} as JwtService,
    chain as unknown as BlockfrostService,
  );
  const check = (id: string) =>
    (
      service as unknown as { activeKeyDRep(id: string): Promise<boolean> }
    ).activeKeyDRep(id);
  return { check, chain };
}
const detail = (over: Record<string, unknown> = {}) => ({
  drep_id: canonical,
  active: true,
  retired: false,
  has_script: false,
  ...over,
});

describe('GovTool Owner registration', () => {
  it('reads the canonical DRep detail from the gateway and accepts an active key DRep', async () => {
    const { check, chain } = owner(() => Promise.resolve(detail()));
    await expect(check(legacy)).resolves.toBe(true);
    expect(chain.readGatewayDrepProfile).toHaveBeenCalledWith(
      canonical,
      'detail',
      expect.any(AbortSignal),
    );
  });

  it.each([{ retired: true }, { active: false }, { has_script: true }])(
    'refuses %j',
    async (over) => {
      await expect(
        owner(() => Promise.resolve(detail(over))).check(legacy),
      ).resolves.toBe(false);
    },
  );

  it('refuses an unknown DRep and answers 503 when the gateway cannot say', async () => {
    await expect(
      owner(() =>
        Promise.reject(
          Object.assign(new Error('404'), { response: { status: 404 } }),
        ),
      ).check(legacy),
    ).resolves.toBe(false);
    await expect(
      owner(() => Promise.reject(new Error('timeout'))).check(legacy),
    ).rejects.toMatchObject({ status: 503 });
    await expect(
      owner(() =>
        Promise.resolve(
          detail({
            drep_id: bech32.encode('drep', bech32.toWords(Buffer.alloc(29, 1))),
          }),
        ),
      ).check(legacy),
    ).rejects.toMatchObject({ status: 503 });
  });
});
