import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { bech32 } from 'bech32';
import request from 'supertest';
import type { Server } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import { HandleModule } from './handle.module';

const stake = bech32.encode(
  'stake',
  bech32.toWords([0xe1, ...Buffer.alloc(28, 1)]),
);
const drep = bech32.encode(
  'drep',
  bech32.toWords([0x22, ...Buffer.alloc(28, 2)]),
);
let app: INestApplication | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
  vi.unstubAllGlobals();
});

// The rollout kill switch: the real module, with only configuration supplied.
it.each([
  ['false', { ADA_HANDLE_ENABLED: 'false' }],
  ['unset', {}],
])(
  'ADA_HANDLE_ENABLED %s answers 503 on both routes without calling the Handle API',
  async (_label, env) => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const module = await Test.createTestingModule({ imports: [HandleModule] })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          CARDANO_NETWORK: 'mainnet',
          REDIS_HOST: '127.0.0.1',
          REDIS_PORT: '1',
          ...env,
        }),
      )
      .compile();
    app = module.createNestApplication();
    await app.init();
    const server = app.getHttpServer() as Server;

    await request(server)
      .post('/handles/lookup')
      .send({ addresses: [stake, drep] })
      .expect(503);
    await request(server).get('/handles/resolve/hopper').expect(503);
    await request(server).get('/handles/resolve/ada@drep').expect(503);
    expect(fetch).not.toHaveBeenCalled();
  },
);
