import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from 'vitest';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { MiscellaneousController } from './miscellaneous.controller';
import { MiscellaneousService } from './miscellaneous.service';
import {
  createValidationTestApp,
  expectValidationError,
} from '../../test/helpers/validation-test-app';

describe('MiscellaneousController request validation', () => {
  let app: INestApplication;
  const miscService = {
    checkTxExists: vi.fn(async () => true),
    transactionStatus: vi.fn(async () => ({ state: 'not_found' })),
    submitTx: vi.fn(async () => 'txhash'),
  };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createValidationTestApp(MiscellaneousController, [
      { provide: MiscellaneousService, useValue: miscService },
    ]);
  });
  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());

  it('POST /misc/submit-tx accepts signed CBOR hex', async () => {
    await http().post('/misc/submit-tx').send({ tx: '84a400' }).expect(201);
    expect(miscService.submitTx).toHaveBeenCalledWith('84a400');
  });

  it.each([{}, { tx: '' }, { tx: 'not-hex' }, { tx: 'abc' }])(
    'POST /misc/submit-tx rejects %p',
    async (body) => {
      const res = await http().post('/misc/submit-tx').send(body).expect(400);
      expectValidationError(res.body, 'body', 'tx');
      expect(miscService.submitTx).not.toHaveBeenCalled();
    },
  );

  it('GET /misc/proposal/:hash/metadata is no longer served', async () => {
    await http()
      .get(`/misc/proposal/${'a'.repeat(64)}/metadata`)
      .expect(404);
  });

  it('has no route that downloads a caller-supplied address', async () => {
    await http()
      .get('/misc/metadata')
      .query({ url: 'https://example.org/m.json' })
      .expect(404);
  });

  it('GET /misc/tx/:hash/exists passes the hash through', async () => {
    await http().get('/misc/tx/abcd/exists').expect(200);
    expect(miscService.checkTxExists).toHaveBeenCalledWith('abcd');
  });

  it('GET /misc/tx/:hash/status answers uncached for a whole hash only', async () => {
    const hash = 'ab'.repeat(32);
    const res = await http().get(`/misc/tx/${hash}/status`).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(miscService.transactionStatus).toHaveBeenCalledWith(hash);
    await http().get('/misc/tx/abcd/status').expect(400);
    expect(miscService.transactionStatus).toHaveBeenCalledTimes(1);
  });
});
