import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConfigService } from '@nestjs/config';
import { PrivateUploadStore } from './private-upload.store';

describe('RustFS S3-compatible private transport', () => {
  const objects = new Map<string, Buffer>();
  const calls: {
    method: string;
    url: string;
    acl: unknown;
    authorization: string;
  }[] = [];
  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const path = req.url.split('?')[0];
    calls.push({
      method: req.method,
      url: path,
      acl: req.headers['x-amz-acl'],
      authorization: req.headers.authorization,
    });
    if (req.method === 'PUT') {
      objects.set(path, Buffer.concat(chunks));
      res.end();
    } else if (req.method === 'GET') {
      res.setHeader('content-type', 'image/png');
      res.end(objects.get(path));
    } else if (req.method === 'DELETE') {
      objects.delete(path);
      res.statusCode = 204;
      res.end();
    } else {
      res.statusCode = 405;
      res.end();
    }
  };
  const server = createServer((req, res) => {
    void handle(req, res).catch(() => {
      res.statusCode = 500;
      res.end();
    });
  });
  let store: PrivateUploadStore;
  beforeAll(async () => {
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    store = new PrivateUploadStore(
      new ConfigService({
        RUSTFS_ENDPOINT: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        RUSTFS_BUCKET: 'private-test',
        RUSTFS_ACCESS_KEY_ID: 'local-test-only',
        RUSTFS_SECRET_ACCESS_KEY: 'local-test-only',
      }),
    );
  });
  afterAll(async () => {
    store.onModuleDestroy();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  it('signs PUT/streamed GET/DELETE without a public ACL or public URL', async () => {
    const bytes = Buffer.from('local fixture');
    await store.put('uploads/uuid', bytes, 'image/png');
    const stream = await store.get('uploads/uuid');
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks)).toEqual(bytes);
    await store.remove('uploads/uuid');
    expect(objects.size).toBe(0);
    expect(calls.map((x) => x.method)).toEqual(['PUT', 'GET', 'DELETE']);
    for (const call of calls) {
      expect(call.url).toBe('/private-test/uploads/uuid');
      expect(call.acl).toBeUndefined();
      expect(call.authorization).toMatch(/^AWS4-HMAC-SHA256/);
    }
  });
  it('fails closed without credentials or bucket configuration', async () => {
    const missing = new PrivateUploadStore(new ConfigService({}));
    await expect(
      missing.put('x', Buffer.from('x'), 'image/png'),
    ).rejects.toMatchObject({ status: 503 });
  });
});
