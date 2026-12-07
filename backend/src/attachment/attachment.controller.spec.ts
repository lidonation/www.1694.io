import { GuardedUploadsService } from './guarded-uploads.service';
import { Jimp, JimpMime } from 'jimp';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AttachmentController } from './attachment.controller';
import { AttachmentService } from './attachment.service';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtStrategy } from 'src/auth/strategies/jwt.strategy';
import { PROFILE_LIMITS as L } from 'src/common/profile-limits';

let app: INestApplication;
let token: string;
const upload = vi.fn(async (_form: FormData) => ({
  ipfs_hash: 'bafy',
  state: 'queued',
}));
let png: Buffer;
let jpeg: Buffer;
const image = (signature: Buffer, size: number) => {
  const bytes = Buffer.alloc(size);
  signature.copy(bytes);
  return bytes;
};
const post = (bytes: Buffer, signedIn = true) =>
  request(app.getHttpServer())
    .post('/attachments/ipfs/add')
    .set('Cookie', signedIn ? `__Host-session1694=${token}` : '')
    .attach('attachment', bytes, {
      filename: 'a.png',
      contentType: 'text/plain',
    });
beforeAll(async () => {
  const pixel = new Jimp({ width: 1, height: 1, color: 0xffffffff });
  png = await pixel.getBuffer(JimpMime.png);
  jpeg = await pixel.getBuffer(JimpMime.jpeg);
  const module = await Test.createTestingModule({
    imports: [JwtModule.register({ secret: 'profile-upload-test-secret' })],
    controllers: [AttachmentController],
    providers: [
      { provide: GuardedUploadsService, useValue: {} },
      JwtStrategy,
      {
        provide: ConfigService,
        useValue: new ConfigService({
          JWT_SECRET: 'profile-upload-test-secret',
        }),
      },
      {
        provide: getDataSourceToken(),
        useValue: {
          getRepository: () => ({
            findOne: async () => ({ id: 1, stakeKey: 'stake1test' }),
          }),
        },
      },
      {
        provide: AttachmentService,
        useValue: { uploadAttachmentToIPFS: upload },
      },
    ],
  }).compile();
  token = module.get(JwtService).sign({
    sub: 1,
    stakeKey: 'stake1test',
    loginMethod: 'hot_wallet',
    browserWalletChallengeVerified: true,
    exp: Math.floor(Date.now() / 1000) + 600,
  });
  app = module.createNestApplication({ logger: false });
  await app.init();
});
afterAll(() => app.close());
beforeEach(() => upload.mockClear());
describe('profile image upload boundary', () => {
  it('requires a signed-in session before parsing/pinning', async () => {
    const expired = new JwtService({
      secret: 'profile-upload-test-secret',
    }).sign({
      sub: 1,
      stakeKey: 'stake1test',
      loginMethod: 'hot_wallet',
      browserWalletChallengeVerified: true,
      exp: 1,
    });
    // A small multipart request without a boundary fails parsing, without
    // racing an early 401 against the writes of a large streamed payload.
    const malformed = (cookie: string) =>
      request(app.getHttpServer())
        .post('/attachments/ipfs/add')
        .set('Cookie', cookie)
        .set('Content-Type', 'multipart/form-data')
        .send('invalid multipart body');
    for (const cookie of [
      '',
      '__Host-session1694=invalid',
      `__Host-session1694=${expired}`,
    ]) {
      await malformed(cookie).expect(401);
    }
    await malformed(`__Host-session1694=${token}`).expect(400);
    expect(upload).not.toHaveBeenCalled();
  });
  it.each([
    ['PNG', () => png, 'image/png'],
    ['JPG', () => jpeg, 'image/jpeg'],
  ])(
    'accepts %s by content up to the inclusive size boundary',
    async (_name, signature, mime) => {
      await post(image(signature(), L.imageBytes)).expect(201);
      const form = upload.mock.calls[0][0];
      expect((form.get('attachment') as File).type).toBe(mime);
      expect((form.get('attachment') as File).size).toBe(L.imageBytes);
      upload.mockClear();
      const res = await post(image(signature(), L.imageBytes + 1)).expect(413);
      expect(res.body.message).toContain(String(L.imageBytes));
      expect(res.body.issues[0].path).toBe('attachment');
      expect(upload).not.toHaveBeenCalled();
    },
  );
  it.each(['GIF89a', '<svg></svg>', '<html>bad</html>', 'plain text'])(
    'rejects non-image content renamed .png: %s',
    async (content) => {
      const res = await post(Buffer.from(content)).expect(400);
      expect(res.body.issues[0].path).toBe('attachment');
      expect(upload).not.toHaveBeenCalled();
    },
  );
});
