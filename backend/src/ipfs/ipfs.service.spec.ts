import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
  type MockInstance,
} from 'vitest';
import { HttpService } from '@nestjs/axios';
import { HttpException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { AxiosRequestConfig, AxiosResponse } from 'axios';
import { Observable } from 'rxjs';
import { of, throwError } from 'rxjs';
import { IpfsService } from './ipfs.service';

const cid = 'bafkreigh2akiscaildc3hkgzw7jvpr3ovbgatw3vqv4kxiloj5xatbdp7y';
const cluster = 'http://ipfs.ipfs.svc.cluster.local:9094';
const gateway = 'http://ipfs.ipfs.svc.cluster.local:8080';
const settings: Record<string, string> = {
  IPFS_CLUSTER_API_URL: cluster,
  IPFS_CLUSTER_API_USER: 'voltaire',
  IPFS_CLUSTER_API_PASSWORD: 'sentinel-secret',
  IPFS_GATEWAY_URL: gateway,
};
const retiredProvider = {
  BLOCKFROST_IPFS_URL: 'https://primary.test',
  BLOCKFROST_IPFS_PROJECT_ID: 'primary-key',
  BLOCKFROST_IPFS_URL_FALLBACK: 'https://fallback.test',
  BLOCKFROST_IPFS_PROJECT_ID_FALLBACK: 'fallback-key',
};
const fail = () => throwError(() => new Error('sentinel-secret'));
const ok = (data: unknown) => of({ data } as AxiosResponse<unknown>);

function setup(overrides: Record<string, string> = {}) {
  const config = { ...settings, ...overrides };
  const http = {
    get: vi.fn<
      (
        url: string,
        config?: AxiosRequestConfig,
      ) => Observable<AxiosResponse<unknown>>
    >(),
    post: vi.fn<
      (
        url: string,
        data?: unknown,
        config?: AxiosRequestConfig,
      ) => Observable<AxiosResponse<unknown>>
    >(),
    delete:
      vi.fn<
        (
          url: string,
          config?: AxiosRequestConfig,
        ) => Observable<AxiosResponse<unknown>>
      >(),
  };
  const service = new IpfsService(
    new ConfigService(config),
    http as unknown as HttpService,
  );
  return { service, http };
}

describe('Contabo IPFS contract', () => {
  let warn: MockInstance;
  beforeEach(() => {
    warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('reads through the gateway without cluster credentials or Kubo RPC', async () => {
    const { service, http } = setup({
      IPFS_CLUSTER_API_URL: '',
      IPFS_CLUSTER_API_USER: '',
      IPFS_CLUSTER_API_PASSWORD: '',
    });
    http.get.mockReturnValue(ok({ title: 'metadata' }));
    expect(await service.getIPFSContent(cid)).toEqual({ title: 'metadata' });
    expect(http.get).toHaveBeenCalledWith(
      `${gateway}/ipfs/${cid}`,
      expect.objectContaining({ timeout: 30_000 }),
    );
    expect(http.get.mock.calls[0][1]).not.toHaveProperty('auth');
  });

  it('prefers canonical gateway over the legacy migration alias', async () => {
    const { service, http } = setup({
      IPFS_KUBO_GATEWAY_URL: 'http://retired:8080',
    });
    http.get.mockReturnValue(ok('data'));
    await service.getIPFSContent(cid);
    expect(http.get.mock.calls[0][0]).toBe(`${gateway}/ipfs/${cid}`);
  });

  it('supports gateway migration alias independently of cluster', async () => {
    const { service, http } = setup({
      IPFS_GATEWAY_URL: '',
      IPFS_KUBO_GATEWAY_URL: gateway,
    });
    http.get.mockReturnValue(ok('data'));
    await service.getIPFSContent(cid);
    expect(http.get.mock.calls[0][0]).toBe(`${gateway}/ipfs/${cid}`);
  });

  it('fails after the cluster gateway without contacting another provider', async () => {
    const { service, http } = setup(retiredProvider);
    http.get.mockReturnValue(fail());
    await expect(service.getIPFSContent(cid)).rejects.toThrow(
      'All IPFS endpoints failed',
    );
    expect(http.get.mock.calls.map((c) => c[0])).toEqual([
      `${gateway}/ipfs/${cid}`,
    ]);
    expect(http.get.mock.calls[0][1]).not.toHaveProperty('headers');
  });

  it.each([
    'IPFS_CLUSTER_API_URL',
    'IPFS_CLUSTER_API_USER',
    'IPFS_CLUSTER_API_PASSWORD',
  ])(
    'rejects partial cluster configuration missing %s without leaking values',
    (key) => {
      expect(() => setup({ [key]: '' })).toThrow(
        'IPFS cluster requires URL, user and password together',
      );
    },
  );

  it.each([
    'http://user:password@host:9094',
    'file:///tmp/api',
    'https://host:9094/?token=secret',
  ])('rejects unsafe cluster URL %s', (url) => {
    expect(() => setup({ IPFS_CLUSTER_API_URL: url })).toThrow(
      'Invalid IPFS cluster URL',
    );
  });

  it('uploads multipart to the cluster with all-peer replication and lowercase response mapping', async () => {
    const { service, http } = setup();
    const form = new FormData();
    form.append('attachment', new Blob(['hello']), 'hello.txt');
    http.post.mockReturnValue(ok([{ cid, name: 'hello.txt', size: 5 }]));
    expect(await service.uploadAttachmentToIPFS(form)).toEqual({
      ipfs_hash: cid,
      name: 'hello.txt',
      size: 5,
      state: 'queued',
    });
    expect(http.post).toHaveBeenCalledTimes(1);
    const [url, input, config] = http.post.mock.calls[0];
    const body = input as FormData;
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe(`${cluster}/add`);
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      'stream-channels': 'false',
      progress: 'false',
      'replication-min': '-1',
      'replication-max': '-1',
    });
    expect(body).toBeInstanceOf(FormData);
    expect(await (body.get('file') as File).text()).toBe('hello');
    expect((body.get('file') as File).name).toBe('hello.txt');
    expect(config).toMatchObject({
      auth: { username: 'voltaire', password: 'sentinel-secret' },
      maxRedirects: 0,
      timeout: 120_000,
    });
  });

  it.each([
    Buffer.from('hello'),
    new Uint8Array(Buffer.from('hello')),
    new Blob(['hello']),
    {
      buffer: Buffer.from('hello'),
      originalname: 'hello.txt',
      mimetype: 'text/plain',
    },
  ])('normalizes binary and Multer attachments to multipart', async (input) => {
    const { service, http } = setup();
    http.post.mockReturnValue(ok([{ cid, name: 'hello.txt', size: 5 }]));
    await service.uploadAttachmentToIPFS(input as Express.Multer.File);
    const body = http.post.mock.calls[0][1] as FormData;
    expect(await (body.get('file') as File).text()).toBe('hello');
  });

  it.each([
    { result: [] },
    { result: [{ name: 'missing-cid' }] },
    { result: [{ cid, size: -1 }] },
  ])(
    'rejects malformed add results without contacting another provider',
    async ({ result }) => {
      const { service, http } = setup(retiredProvider);
      http.post.mockReturnValue(ok(result));
      const form = new FormData();
      form.append('file', new Blob(['hello']), 'hello.txt');
      await expect(service.uploadAttachmentToIPFS(form)).rejects.toThrow(
        'All IPFS endpoints failed',
      );
      expect(http.post).toHaveBeenCalledTimes(1);
      expect(http.post.mock.calls[0][0]).toContain(`${cluster}/add`);
    },
  );

  it('queues cluster pins and unpins via REST, never Kubo RPC', async () => {
    const { service, http } = setup();
    http.post.mockReturnValue(ok({}));
    http.delete.mockReturnValue(ok({}));
    expect(await service.pinAttachmentToIPFS(cid)).toEqual({
      ipfs_hash: cid,
      state: 'queued',
    });
    expect(http.post.mock.calls[0][0]).toContain(`${cluster}/pins/${cid}`);
    expect(await service.unpinAttachmentFromIPFS(cid)).toEqual({
      ipfs_hash: cid,
      state: 'unpinned',
    });
    expect(http.delete).toHaveBeenCalledWith(
      `${cluster}/pins/${cid}`,
      expect.objectContaining({
        auth: { username: 'voltaire', password: 'sentinel-secret' },
      }),
    );
  });

  it.each([
    ['pinned', 'pinned'],
    ['pinning', 'queued'],
    ['pin_queued', 'queued'],
    ['pin_error', 'failed'],
    ['cluster_error', 'failed'],
    ['unpinned', 'queued'],
  ])('aggregates peer status %s as %s', async (status, expected) => {
    const { service, http } = setup();
    http.get.mockReturnValue(
      ok({
        peer_map: {
          a: { status: 'pinned' },
          b: { status },
          c: { status: 'pinned' },
        },
      }),
    );
    expect(await service.checkPinStatus(cid)).toMatchObject({
      ipfs_hash: cid,
      state: expected,
    });
    expect(http.get.mock.calls[0][0]).toBe(`${cluster}/pins/${cid}`);
  });

  it('does not mistake an empty peer map for a fully pinned cluster', async () => {
    const { service, http } = setup();
    http.get.mockReturnValue(ok({ peer_map: {} }));
    expect(await service.checkPinStatus(cid)).toMatchObject({
      state: 'queued',
    });
  });

  it.each(['pin', 'status', 'unpin'])(
    'fails %s after the cluster without contacting another provider',
    async (operation) => {
      const { service, http } = setup(retiredProvider);
      http.post.mockReturnValue(fail());
      http.get.mockReturnValue(fail());
      http.delete.mockReturnValue(fail());
      const request =
        operation === 'pin'
          ? service.pinAttachmentToIPFS(cid)
          : operation === 'status'
            ? service.checkPinStatus(cid)
            : service.unpinAttachmentFromIPFS(cid);
      await expect(request).rejects.toThrow('All IPFS endpoints failed');
      const urls = [http.post, http.get, http.delete].flatMap((method) =>
        method.mock.calls.map((call) => call[0]),
      );
      expect(urls).toEqual([expect.stringContaining(`${cluster}/pins/${cid}`)]);
    },
  );

  it('streams gateway content without credentials', async () => {
    const { service, http } = setup(retiredProvider);
    const pipe = vi.fn().mockReturnValue('streamed');
    http.get.mockReturnValueOnce(
      of({
        data: { pipe },
        headers: { 'content-type': 'text/plain' },
      } as unknown as AxiosResponse<unknown>),
    );
    const res = { setHeader: vi.fn() };
    expect(
      await service.getAttachmentFromIPFS(cid, res as unknown as Response),
    ).toBe('streamed');
    expect(http.get.mock.calls[0][0]).toBe(`${gateway}/ipfs/${cid}`);
    expect(http.get.mock.calls[0][1]).toMatchObject({ responseType: 'stream' });
    expect(http.get.mock.calls[0][1]).not.toHaveProperty('auth');
    expect(http.get.mock.calls[0][1]).not.toHaveProperty('headers');
    expect(res.setHeader).toHaveBeenCalledWith('content-type', 'text/plain');
    expect(pipe).toHaveBeenCalledWith(res);
  });

  it('fails a stream after the gateway without contacting another provider', async () => {
    const { service, http } = setup(retiredProvider);
    http.get.mockReturnValue(fail());
    await expect(
      service.getAttachmentFromIPFS(cid, {} as Response),
    ).rejects.toThrow('Failed to stream IPFS content');
    expect(http.get).toHaveBeenCalledTimes(1);
  });

  it('refuses uploads without a cluster and ignores the retired RPC setting', async () => {
    const { service, http } = setup({
      ...retiredProvider,
      IPFS_CLUSTER_API_URL: '',
      IPFS_CLUSTER_API_USER: '',
      IPFS_CLUSTER_API_PASSWORD: '',
      IPFS_KUBO_API_URL: 'http://retired:5001',
    });
    await expect(
      service.uploadAttachmentToIPFS(Buffer.alloc(0)),
    ).rejects.toThrow('All IPFS endpoints failed');
    expect(http.post).not.toHaveBeenCalled();
  });

  it('rejects ambiguous multipart uploads before sending data', async () => {
    const { service, http } = setup();
    const form = new FormData();
    form.append('file', new Blob(['one']));
    form.append('file', new Blob(['two']));
    await expect(service.uploadAttachmentToIPFS(form)).rejects.toThrow(
      'Expected one attachment file',
    );
    expect(http.post).not.toHaveBeenCalled();
  });

  it.each([
    [{ response: { status: 401 } }, '401'],
    [{ code: 'ECONNABORTED' }, 'ECONNABORTED'],
    [{}, 'error'],
  ])(
    'logs the upstream status or error code without the error message',
    async (detail, reason) => {
      const { service, http } = setup();
      http.get.mockReturnValue(
        throwError(() => Object.assign(new Error('sentinel-secret'), detail)),
      );
      await expect(service.getIPFSContent(cid)).rejects.toThrow(HttpException);
      expect(warn.mock.calls.map((call: unknown[]) => call[0])).toEqual([
        `IPFS [cluster-gateway] failed: ${reason}`,
      ]);
    },
  );

  it.each(['../../api/v0/id', `${cid}/%2e%2e/x`, `${cid}?filename=x`, ''])(
    'rejects unsafe IPFS path %p before calling any upstream',
    async (path) => {
      const { service, http } = setup();
      await expect(service.getIPFSContent(path)).rejects.toThrow(
        'Invalid IPFS path',
      );
      await expect(
        service.getAttachmentFromIPFS(path, {} as Response),
      ).rejects.toThrow('Invalid IPFS path');
      expect(http.get).not.toHaveBeenCalled();
    },
  );

  it('reads IPFS paths below a CID through the gateway', async () => {
    const { service, http } = setup();
    http.get.mockReturnValue(ok({ title: 'metadata' }));
    await service.getIPFSContent(`${cid}/metadata.jsonld`);
    expect(http.get.mock.calls[0][0]).toBe(
      `${gateway}/ipfs/${cid}/metadata.jsonld`,
    );
  });

  it('sanitizes upstream errors in logs and client responses', async () => {
    const { service, http } = setup();
    http.get.mockReturnValue(fail());
    await expect(service.getIPFSContent(cid)).rejects.toThrow(HttpException);
    try {
      await service.getIPFSContent(cid);
    } catch (error) {
      expect(JSON.stringify(error)).not.toContain('sentinel-secret');
    }
    expect(JSON.stringify(warn.mock.calls)).not.toContain('sentinel-secret');
  });
});
