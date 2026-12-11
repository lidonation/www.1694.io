import { ServiceUnavailableException } from '@nestjs/common';
import { BlockList, isIP, SocketAddress } from 'node:net';
import type { Request } from 'express';

const unavailable = () =>
  new ServiceUnavailableException('The dispute client cannot be established.');
function address(value: string): string {
  const version = isIP(value);
  if (!version) throw unavailable();
  const canonical = new SocketAddress({
    address: value,
    family: version === 6 ? 'ipv6' : 'ipv4',
  }).address;
  return canonical.startsWith('::ffff:') && isIP(canonical.slice(7)) === 4
    ? canonical.slice(7)
    : canonical;
}
const family = (value: string) =>
  isIP(value) === 6 ? ('ipv6' as const) : ('ipv4' as const);

/** Parses `ENTITY_DISPUTE_TRUSTED_PROXIES`; throws on malformed or catch-all entries. */
export function trustedProxies(configured: string): BlockList {
  if (configured.length > 4096) throw unavailable();
  const entries = configured.split(',').map((v) => v.trim());
  if (entries.length > 32) throw unavailable();
  const trusted = new BlockList();
  for (const entry of entries) {
    const parts = entry.split('/');
    const ip = address(parts[0]);
    if (parts.length === 1) trusted.addAddress(ip, family(ip));
    else {
      const bits = Number(parts[1]);
      if (
        parts.length !== 2 ||
        !/^\d+$/.test(parts[1]) ||
        bits < 1 ||
        bits > (isIP(ip) === 6 ? 128 : 32)
      )
        throw unavailable();
      trusted.addSubnet(ip, bits, family(ip));
    }
  }
  return trusted;
}

let cached: { configured: string; trusted: BlockList } | undefined;
function cachedProxies(configured: string): BlockList {
  if (cached?.configured !== configured)
    cached = { configured, trusted: trustedProxies(configured) };
  return cached.trusted;
}

/** Trust forwarding only through deployment-owned hops, walking from the socket inward. */
export function disputeClient(
  req: Pick<Request, 'headers'> & {
    socket: Pick<Request['socket'], 'remoteAddress'>;
  },
  configured?: string,
): string {
  const peer = address(req.socket.remoteAddress ?? '');
  if (!configured?.trim()) return peer;
  const trusted = cachedProxies(configured);
  if (!trusted.check(peer, family(peer))) return peer;
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded !== 'string' || forwarded.length > 4096)
    throw unavailable();
  const hops = forwarded.split(',');
  if (hops.length > 32) throw unavailable();
  for (const hop of hops.reverse()) {
    const ip = address(hop.trim());
    if (!trusted.check(ip, family(ip))) return ip;
  }
  throw unavailable();
}

function ipv6Groups(ip: string): string[] {
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(ip)?.[1];
  let text = ip;
  if (dotted) {
    const [a, b, c, d] = dotted.split('.').map(Number);
    text = `${ip.slice(0, -dotted.length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = text.split('::');
  const left = head ? head.split(':') : [];
  const right = tail === undefined || tail === '' ? [] : tail.split(':');
  const fill =
    tail === undefined ? [] : new Array<string>(8 - left.length - right.length);
  return [...left, ...fill.fill('0'), ...right].map((g) =>
    parseInt(g, 16).toString(16),
  );
}

/**
 * Quota bucket for a normalized client address. An IPv6 host usually controls
 * a whole /64, so the interface identifier is dropped; IPv4 stays per address.
 */
export function disputeClientBucket(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  return `${ipv6Groups(ip).slice(0, 4).join(':')}::/64`;
}
