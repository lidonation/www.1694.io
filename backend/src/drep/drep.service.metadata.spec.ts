import { describe, it, expect, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { blake2bHex } from 'blakejs';
import { DrepService } from './drep.service';
import { MetadataFetchError } from './metadata-fetcher';
import { MetadataValidationStatus as Status } from 'src/common/types';

const document = { hashAlgorithm: 'blake2b-256', body: { givenName: 'Ada' } };
const bytes = Buffer.from(JSON.stringify(document));
const hash = blake2bHex(bytes, undefined, 32);
const setup = (value: Buffer | Error = bytes) => {
  const fetch =
    value instanceof Error
      ? vi.fn().mockRejectedValue(value)
      : vi.fn().mockResolvedValue(value);
  const service = Object.assign(Object.create(DrepService.prototype), {
    metadataFetcher: { fetch },
  }) as DrepService;
  return { service, fetch };
};
describe('self-hosted metadata validation', () => {
  it('accepts only a fetched, valid document with an exact byte hash; returns no document', async () => {
    const { service } = setup();
    expect(
      await service.validateMetadata({ hash, url: 'https://example.org/m' }),
    ).toEqual({ valid: true });
  });
  it('does not normalize pretty-printed hosted bytes before hashing', async () => {
    const { service } = setup(Buffer.from(JSON.stringify(document, null, 2)));
    expect(
      await service.validateMetadata({ hash, url: 'https://example.org/m' }),
    ).toEqual({ valid: false, status: Status.INVALID_HASH });
  });
  it.each([
    Buffer.from('not json'),
    Buffer.from([0xff]),
    Buffer.from('{"hashAlgorithm":"blake2b-256","body":{"givenName":7}}'),
    Buffer.from('null'),
    Buffer.from('{}'),
    Buffer.from('{"hashAlgorithm":"sha256","body":{}}'),
  ])(
    'rejects invalid metadata even when its byte hash matches',
    async (body) => {
      const { service } = setup(body);
      expect(
        await service.validateMetadata({
          hash: blake2bHex(body, undefined, 32),
          url: 'https://example.org/m',
        }),
      ).toEqual({ valid: false, status: Status.INCORRECT_FORMAT });
    },
  );
  it('logs the failure reason without the user-supplied URL', async () => {
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const error = Object.assign(new Error('getaddrinfo ENOTFOUND'), {
      code: 'ENOTFOUND',
    });
    const { service } = setup(error);
    await service.validateMetadata({
      hash,
      url: 'https://example.org/m?token=secret',
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('ENOTFOUND');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret');
    warn.mockRestore();
  });
  it('fails closed on unexpected errors', async () => {
    const { service } = setup(new Error('unexpected'));
    expect(
      await service.validateMetadata({ hash, url: 'https://example.org/m' }),
    ).toEqual({ valid: false, status: Status.URL_NOT_FOUND });
  });
});

it.each([Status.URL_NOT_ALLOWED, Status.URL_NOT_FOUND, Status.FILE_TOO_LARGE])(
  'preserves named fetch outcome %s',
  async (status) => {
    const { service } = setup(new MetadataFetchError(status));
    expect(
      await service.validateMetadata({ hash, url: 'https://example.org/m' }),
    ).toEqual({ valid: false, status });
  },
);

it('pins prepared UTF8 text without reserializing, and retains the legacy object contract', async () => {
  const uploadAttachmentToIPFS = vi
    .fn()
    .mockResolvedValue({ ipfs_hash: 'cid' });
  const service = Object.assign(Object.create(DrepService.prototype), {
    ipfsService: { uploadAttachmentToIPFS },
  }) as DrepService;
  const text = JSON.stringify(document, null, 2) + '\n';
  await service.saveMetadata(text);
  expect(uploadAttachmentToIPFS).toHaveBeenLastCalledWith(
    Buffer.from(text, 'utf8'),
  );
  await service.saveMetadata(document);
  expect(uploadAttachmentToIPFS).toHaveBeenLastCalledWith(bytes);
});
