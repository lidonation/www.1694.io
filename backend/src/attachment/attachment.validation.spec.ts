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
import { AttachmentController } from './attachment.controller';
import { AttachmentService } from './attachment.service';
import {
  createValidationTestApp,
  expectValidationError,
} from '../../test/helpers/validation-test-app';

describe('AttachmentController request validation', () => {
  let app: INestApplication;
  const attachmentService = {
    getSingleAttachmentByName: vi.fn(async () => null),
    insertAttachment: vi.fn(async () => ({ name: 'a.png' })),
    getAttachmentFromIPFS: vi.fn(async (_hash, res) => res.send('ok')),
    uploadAttachmentToIPFS: vi.fn(async () => ({ cid: 'bafy' })),
  };
  const http = () => request(app.getHttpServer());
  const png = Buffer.from('89504e470d0a1a0a', 'hex');

  beforeAll(async () => {
    app = await createValidationTestApp(AttachmentController, [
      { provide: AttachmentService, useValue: attachmentService },
    ]);
  });
  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());

  it('POST /attachments/add accepts the note editor upload (parentId "null")', async () => {
    await http()
      .post('/attachments/add')
      .attach('attachment', png, {
        filename: 'a.png',
        contentType: 'image/png',
      })
      .field('parentEntity', 'note')
      .field('parentId', 'null')
      .expect(201);
    expect(attachmentService.insertAttachment).toHaveBeenCalledWith(
      expect.objectContaining({ originalname: 'a.png' }),
      'image/png',
      undefined,
      'note',
    );
  });

  it('POST /attachments/add parses a numeric parentId', async () => {
    await http()
      .post('/attachments/add')
      .attach('attachment', png, {
        filename: 'a.png',
        contentType: 'image/png',
      })
      .field('parentEntity', 'drep')
      .field('parentId', '12')
      .expect(201);
    expect(attachmentService.insertAttachment).toHaveBeenCalledWith(
      expect.anything(),
      'image/png',
      12,
      'drep',
    );
  });

  it('POST /attachments/add rejects a missing file', async () => {
    const res = await http()
      .post('/attachments/add')
      .field('parentEntity', 'note')
      .expect(400);
    expectValidationError(res.body, 'body', 'attachment');
    expect(attachmentService.insertAttachment).not.toHaveBeenCalled();
  });

  it.each([
    ['parentEntity', 'user'],
    ['parentId', 'abc'],
    ['parentId', '9007199254740993'],
    ['parentId', '9'.repeat(400)],
  ])('POST /attachments/add rejects a bad %s', async (field, value) => {
    const res = await http()
      .post('/attachments/add')
      .attach('attachment', png, {
        filename: 'a.png',
        contentType: 'image/png',
      })
      .field(field, value)
      .expect(400);
    expectValidationError(res.body, 'body', field);
    expect(attachmentService.insertAttachment).not.toHaveBeenCalled();
  });

  it('POST /attachments/ipfs/add requires a file', async () => {
    await http()
      .post('/attachments/ipfs/add')
      .attach('attachment', png, {
        filename: 'a.png',
        contentType: 'image/png',
      })
      .expect(201);
    const res = await http().post('/attachments/ipfs/add').expect(400);
    expectValidationError(res.body, 'body', 'attachment');
  });

  it('GET routes pass their names through', async () => {
    await http().get('/attachments/a.png').expect(404);
    expect(attachmentService.getSingleAttachmentByName).toHaveBeenCalledWith(
      'a.png',
    );
    await http().get('/attachments/ipfs/bafy').expect(200);
  });
});
