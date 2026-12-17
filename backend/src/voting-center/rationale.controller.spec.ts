import { expect, test, vi } from 'vitest';
import type { Request } from 'express';
import { RationaleController } from './rationale.controller';
import { rationalePublication } from './rationale.contract';

const action = `${'a'.repeat(64)}#3`;
const credential = 'drep1test';
const cid = `bafy${'a'.repeat(55)}`;
const metadataText = `{
  "hashAlgorithm":"blake2b-256",
  "body":{"comment":"Vote rationale — 日本語"},
  "@context":{"CIP100":"https://github.com/cardano-foundation/CIPs/blob/master/CIP-0100/README.md#","body":{"@id":"CIP100:body"}}
}`;
const req = {} as Request;

function setup() {
  const require = vi.fn().mockResolvedValue({ credential });
  const review = vi.fn().mockResolvedValue({});
  const upload = vi.fn().mockResolvedValue({ ipfs_hash: cid });
  const eligibility = vi.fn().mockResolvedValue({ eligible: true });
  const controller = new RationaleController(
    { require } as never,
    { review } as never,
    { uploadAttachmentToIPFS: upload } as never,
    { eligibility } as never,
  );
  return { controller, require, review, upload, eligibility };
}

test('validates CIP-100 rationale only and keeps the original bytes', async () => {
  const { controller, require, review, upload } = setup();
  const input = rationalePublication.parse({ credential, metadataText });
  await expect(controller.publish(action, input, req)).resolves.toEqual({
    url: `ipfs://${cid}`,
  });
  expect(require).toHaveBeenCalledWith(req, 'drep');
  expect(review).toHaveBeenCalledWith(credential, action);
  expect(upload).toHaveBeenCalledWith(Buffer.from(metadataText, 'utf8'));
  for (const invalid of [
    '{',
    '{}',
    metadataText.replace('Vote rationale — 日本語', ' '.repeat(10_001)),
  ]) {
    expect(
      rationalePublication.safeParse({ credential, metadataText: invalid })
        .success,
    ).toBe(false);
  }
});

test('publishes as a verified committee member only while eligible for that action', async () => {
  const { controller, require, review, eligibility, upload } = setup();
  const input = rationalePublication.parse({
    role: 'committee',
    credential,
    metadataText,
  });
  await expect(controller.publish(action, input, req)).resolves.toEqual({
    url: `ipfs://${cid}`,
  });
  expect(require).toHaveBeenCalledWith(req, 'committee');
  expect(eligibility).toHaveBeenCalledWith(req, action);
  expect(review).not.toHaveBeenCalled();
  upload.mockClear();
  await expect(
    controller.publish(action, { ...input, credential: 'switched' }, req),
  ).rejects.toMatchObject({ status: 403 });
  expect(eligibility).toHaveBeenCalledTimes(1);
  eligibility.mockResolvedValueOnce({ eligible: false });
  await expect(controller.publish(action, input, req)).rejects.toMatchObject({
    status: 404,
  });
  expect(upload).not.toHaveBeenCalled();
});

test('refuses missing, wrong-role and switched sessions and closed actions before upload', async () => {
  const { controller, require, review, upload } = setup();
  const input = { credential, metadataText };
  for (const status of [401, 403]) {
    require.mockRejectedValueOnce({ status });
    await expect(controller.publish(action, input, req)).rejects.toMatchObject({
      status,
    });
  }
  await expect(
    controller.publish(action, { ...input, credential: 'switched' }, req),
  ).rejects.toMatchObject({ status: 403 });
  expect(review).not.toHaveBeenCalled();
  review.mockRejectedValueOnce({ status: 404 });
  await expect(controller.publish(action, input, req)).rejects.toMatchObject({
    status: 404,
  });
  expect(upload).not.toHaveBeenCalled();
});
