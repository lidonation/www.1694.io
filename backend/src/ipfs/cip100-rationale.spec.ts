import { blake2bHex } from 'blakejs';
import { expect, test, vi } from 'vitest';
import { uploadCip100Rationale } from './cip100-rationale';

test('anchors the exact uploaded CIP-100 bytes', async () => {
  const cid = `Qm${'a'.repeat(44)}`;
  const comment = 'é'.repeat(5_000);
  const upload = vi.fn((bytes: Buffer) =>
    Promise.resolve({
      ipfs_hash: cid,
      name: 'rationale.json',
      size: bytes.length,
    }),
  );
  const result = await uploadCip100Rationale(
    { uploadAttachmentToIPFS: upload },
    comment,
  );
  const [[bytes]] = upload.mock.calls;
  expect(JSON.parse(bytes.toString('utf8'))).toMatchObject({
    hashAlgorithm: 'blake2b-256',
    body: { comment },
  });
  expect(result).toEqual({
    url: `ipfs://${cid}`,
    hash: blake2bHex(bytes, undefined, 32),
  });
});

test('skips blank rationale and refuses an invalid IPFS address', async () => {
  const upload = vi.fn().mockResolvedValueOnce({}).mockResolvedValue({
    ipfs_hash: 'https://example.invalid',
  });
  const ipfs = { uploadAttachmentToIPFS: upload };
  expect(await uploadCip100Rationale(ipfs, '  ')).toBeNull();
  expect(upload).not.toHaveBeenCalled();
  await expect(
    uploadCip100Rationale(ipfs, 'missing CID'),
  ).rejects.toMatchObject({ status: 502 });
  await expect(uploadCip100Rationale(ipfs, 'rationale')).rejects.toThrow(
    'Invalid IPFS address',
  );
});
