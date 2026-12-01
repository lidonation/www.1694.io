import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { blake2bHex } from 'blakejs';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import {
  BlockfrostService,
  MAX_ANCHOR_BYTES,
} from '../blockfrost/blockfrost.service';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { staged } from '../blockfrost/sync-run';

// A hash-matched file is immutable, so only unchecked, missing or unverified anchors are read again.
export const ANCHOR_NEEDS_SYNC =
  "m.proposalId IS NULL OR m.anchorCheck IS NULL OR (m.error IS NOT NULL AND m.anchorCheck <> 'match')";
const blocked = new BlockList();
// Same public-address policy as the API metadata fetcher; queue builds independently.
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const)
  blocked.addSubnet(address, prefix, 'ipv4');
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
for (const [address, prefix] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
] as const)
  blocked.addSubnet(address, prefix, 'ipv6');

export interface AnchorResult {
  anchorCheck: 'match' | 'mismatch' | 'unreachable';
  jsonMetadata: unknown;
  bytes: string | null;
  error: { message: string; ts: string } | null;
}
const failure = (
  anchorCheck: AnchorResult['anchorCheck'],
  message: string,
): AnchorResult => ({
  anchorCheck,
  jsonMetadata: null,
  bytes: null,
  error: { message, ts: new Date().toISOString() },
});
function checkBytes(bytes: Buffer, hash: string): AnchorResult {
  if (bytes.length > MAX_ANCHOR_BYTES)
    return failure('unreachable', 'Anchor exceeds size limit');
  if (blake2bHex(bytes, undefined, 32) !== hash?.toLowerCase())
    return failure('mismatch', 'Anchor hash mismatch');
  try {
    const jsonMetadata: unknown = JSON.parse(bytes.toString('utf8'));
    if (
      jsonMetadata === null ||
      typeof jsonMetadata !== 'object' ||
      Array.isArray(jsonMetadata)
    )
      throw new Error('Invalid metadata document');
    return {
      anchorCheck: 'match',
      jsonMetadata,
      bytes: bytes.toString('hex'),
      error: null,
    };
  } catch {
    return {
      ...failure('match', 'Anchor is not a JSON object'),
      bytes: bytes.toString('hex'),
    };
  }
}
async function publicGet(url: string, http: HttpService): Promise<Buffer> {
  const parsed = new URL(url);
  if (
    !['https:', 'http:'].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.hash ||
    url.length > 4096
  )
    throw new Error('Anchor URL not allowed');
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  const family = isIP(host);
  const addresses = family
    ? [{ address: host, family }]
    : await lookup(host, { all: true, verbatim: true });
  if (
    !addresses.length ||
    addresses.some(({ address, family }) =>
      family === 4
        ? blocked.check(address, 'ipv4')
        : !globalV6.check(address, 'ipv6') || blocked.check(address, 'ipv6'),
    )
  )
    throw new Error('Anchor address not public');
  const pinned = addresses[0];
  const response = await firstValueFrom(
    http.get<ArrayBuffer>(url, {
      responseType: 'arraybuffer',
      timeout: 10000,
      maxRedirects: 0,
      maxContentLength: MAX_ANCHOR_BYTES,
      proxy: false,
      lookup: (_host, options, callback) => {
        if ('all' in options && options.all)
          callback(null, [{ ...pinned, family: pinned.family === 6 ? 6 : 4 }]);
        else callback(null, pinned.address, pinned.family === 6 ? 6 : 4);
      },
    }),
  );
  return Buffer.from(response.data);
}

export async function fetchAnchor(
  url: string,
  hash: string,
  http: HttpService,
  provider: Pick<BlockfrostService, 'getIpfsContent'>,
): Promise<AnchorResult> {
  return staged(`anchor:${url}:${hash}`, async () => {
    const ipfs = url.startsWith('ipfs://');
    const path = ipfs ? url.slice('ipfs://'.length) : '';
    const candidates = ipfs
      ? [
          null,
          ...[
            'https://ipfs.io/ipfs/',
            'https://cloudflare-ipfs.com/ipfs/',
            'https://dweb.link/ipfs/',
            'https://gateway.pinata.cloud/ipfs/',
          ].map((g) => g + path),
        ]
      : [url];
    let mismatch: AnchorResult | null = null;
    for (const candidate of candidates) {
      try {
        const bytes =
          candidate === null
            ? await provider.getIpfsContent(path)
            : await publicGet(candidate, http);
        const result = checkBytes(Buffer.from(bytes), hash);
        if (result.anchorCheck === 'match') return result;
        if (result.anchorCheck === 'mismatch') mismatch = result;
      } catch (error) {
        if (error instanceof ProviderDeferred) throw error;
      }
    }
    return mismatch ?? failure('unreachable', 'Anchor could not be fetched');
  });
}

export async function readProposalAnchor(
  provider: Pick<BlockfrostService, 'getProposalMetadata' | 'getIpfsContent'>,
  http: HttpService,
  txHash: string,
  certIndex: number,
  fallback: () => Promise<{ url: string; hash: string } | null>,
) {
  let value: unknown;
  try {
    value = await provider.getProposalMetadata(txHash, certIndex);
  } catch (error: unknown) {
    if (error instanceof ProviderDeferred) throw error;
    if (
      !error ||
      typeof error !== 'object' ||
      !('status' in error) ||
      error.status !== 404
    )
      throw error;
  }
  const meta =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : null;
  const providerAnchor =
    typeof meta?.url === 'string' &&
    typeof meta?.hash === 'string' &&
    meta.url &&
    meta.hash
      ? { url: meta.url, hash: meta.hash }
      : null;
  const anchor = providerAnchor ?? (await fallback());
  if (!anchor)
    return {
      url: null,
      hash: null,
      ...failure('unreachable', 'No anchor URL found'),
    };
  if (
    providerAnchor &&
    typeof meta?.bytes === 'string' &&
    /^(?:[a-fA-F0-9]{2})+$/.test(meta.bytes) &&
    meta.bytes.length <= MAX_ANCHOR_BYTES * 2
  )
    return {
      ...anchor,
      ...checkBytes(Buffer.from(meta.bytes, 'hex'), anchor.hash),
    };
  return {
    ...anchor,
    ...(await fetchAnchor(anchor.url, anchor.hash, http, provider)),
  };
}
