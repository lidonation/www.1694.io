import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Server } from 'http';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { AttachmentController } from '../src/attachment/attachment.controller';
import { AttachmentService } from '../src/attachment/attachment.service';
import { Attachment } from '../src/entities/attachment.entity';
import { Note } from '../src/entities/note.entity';
import { Drep } from '../src/entities/drep.entity';
import { Comment } from '../src/entities/comment.entity';
import { Reaction } from '../src/entities/reaction.entity';
import { Signature } from '../src/entities/signatures.entity';
import { IpfsService } from '../src/ipfs/ipfs.service';
import { AttachmentRepository } from '../src/repository/voltaire/attachment.repository';

// Use a disposable database: ATTACHMENT_TEST_DB_URL=postgres://... yarn test:e2e attachments
// This suite owns only its schema and uses no application services.
describe('Attachment upload and download HTTP contract', () => {
  let db: DataSource, app: INestApplication, server: Server;
  const schema = `attachments_${process.pid}`;

  beforeAll(async () => {
    if (!process.env.ATTACHMENT_TEST_DB_URL)
      throw new Error(
        'Set ATTACHMENT_TEST_DB_URL to a disposable PostgreSQL database',
      );
    db = new DataSource({
      type: 'postgres',
      url: process.env.ATTACHMENT_TEST_DB_URL,
      schema,
      extra: { options: `-c search_path=${schema}` },
      entities: [Attachment, Note, Drep, Comment, Reaction, Signature],
    });
    await db.initialize();
    await db.query(`CREATE SCHEMA "${schema}"`);
    await db.synchronize();
    const module = await Test.createTestingModule({
      controllers: [AttachmentController],
      providers: [
        AttachmentService,
        {
          provide: AttachmentRepository,
          useValue: new AttachmentRepository(db),
        },
        { provide: IpfsService, useValue: {} },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (db?.isInitialized) {
      await db.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await db.destroy();
    }
  });

  it('isolates active SVG content while retaining inline image delivery', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(document.domain)</script><rect width="20" height="20"/></svg>',
    );
    const uploaded = await request(server)
      .post('/attachments/add')
      .field('parentId', 'null')
      .field('parentEntity', 'note')
      .attach('attachment', svg, {
        filename: 'drawing.svg',
        contentType: 'image/svg+xml',
      })
      .expect(201);
    const { name } = uploaded.body as { name: string };
    await request(server)
      .get(`/attachments/${name}`)
      .expect(200)
      .expect('Content-Type', 'image/svg+xml')
      .expect('Content-Disposition', `inline; filename=${name}`)
      .expect('X-Content-Type-Options', 'nosniff')
      .expect(
        'Content-Security-Policy',
        "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      );
    const stored = await db.getRepository(Attachment).findOneByOrFail({ name });
    expect(stored.url).toEqual(svg);
  });

  test.each([
    [
      'picture.PNG',
      'image/png',
      'png',
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1cAAAAASUVORK5CYII=',
        'base64',
      ),
    ],
    [
      'report.PDF',
      'application/pdf',
      'pdf',
      Buffer.from('%PDF-1.4\nfirst file\n%%EOF'),
    ],
  ])(
    'round trips %s using the returned name',
    async (original, mime, type, bytes) => {
      const upload = (content: Buffer) =>
        request(server)
          .post('/attachments/add')
          .field('parentId', 'null')
          .field('parentEntity', 'note')
          .attach('attachment', content, {
            filename: original,
            contentType: mime,
          });
      const first = await upload(bytes).expect(201);
      const secondBytes = Buffer.concat([bytes, Buffer.from('\nsecond file')]);
      const second = await upload(secondBytes).expect(201);
      const a = first.body as { name: string; attachmentType: string };
      const b = second.body as { name: string; attachmentType: string };
      expect(a.name).toMatch(new RegExp(`^[a-f0-9]{32}\\.${type}$`));
      expect(b.name).toMatch(new RegExp(`^[a-f0-9]{32}\\.${type}$`));
      expect(a).toEqual({
        name: a.name,
        attachmentType: type,
      });
      expect(b).toEqual({
        name: b.name,
        attachmentType: type,
      });
      expect(b.name).not.toBe(a.name);
      await request(server)
        .get(`/attachments/${encodeURIComponent(original)}`)
        .expect(404);
      for (const [name, expected] of [
        [a.name, bytes],
        [b.name, secondBytes],
      ] as const) {
        const download = await request(server)
          .get(`/attachments/${name}`)
          .expect(200);
        expect(download.headers['content-type']).toBe(mime);
        expect(download.headers['x-content-type-options']).toBe('nosniff');
        expect(download.headers['content-security-policy']).toBeUndefined();
        expect(download.headers['content-disposition']).toBe(
          `inline; filename=${name}`,
        );
        expect(download.body).toEqual(expected);
      }
      expect(await db.getRepository(Attachment).countBy({ name: a.name })).toBe(
        1,
      );
      expect(await db.getRepository(Attachment).countBy({ name: b.name })).toBe(
        1,
      );
    },
  );
});
