import { BadGatewayException, ConflictException } from '@nestjs/common';
import { blake2bHex } from 'blakejs';
import { z } from 'zod';
import type { IpfsService } from './ipfs.service';

const MAX_RATIONALE_BYTES = 64 * 1024;

export async function uploadCip100Rationale(
  ipfs: Pick<IpfsService, 'uploadAttachmentToIPFS'>,
  comment: string,
) {
  if (!comment.trim()) return null;
  const document = JSON.stringify({
    '@context': {
      CIP100:
        'https://github.com/cardano-foundation/CIPs/blob/master/CIP-0100/README.md#',
      body: {
        '@id': 'CIP100:body',
        '@context': { comment: 'CIP100:comment' },
      },
    },
    hashAlgorithm: 'blake2b-256',
    body: { comment },
  });
  const bytes = Buffer.from(document, 'utf8');
  if (bytes.length > MAX_RATIONALE_BYTES)
    throw new ConflictException('Rationale is too large');
  const result = z
    .object({
      ipfs_hash: z
        .string()
        .regex(/^(?:b[a-z2-7]{20,110}|Qm[1-9A-HJ-NP-Za-km-z]{44})$/),
    })
    .safeParse(await ipfs.uploadAttachmentToIPFS(bytes));
  if (!result.success) throw new BadGatewayException('Invalid IPFS address');
  const cid = result.data.ipfs_hash;
  return { url: `ipfs://${cid}`, hash: blake2bHex(bytes, undefined, 32) };
}
