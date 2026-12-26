import { expect, it } from 'vitest';
import {
  disputeClient,
  disputeClientBucket,
  trustedProxies,
} from './dispute-client';
const req = (peer: string, forwarded?: string) => ({
  socket: { remoteAddress: peer },
  headers: { 'x-forwarded-for': forwarded },
});
it('uses the transport peer by default and normalizes mapped IPv4', () => {
  expect(disputeClient(req('::ffff:192.0.2.1', '198.51.100.1'))).toBe(
    '192.0.2.1',
  );
});
it('walks only explicitly trusted hops, never an attacker-supplied leftmost address', () => {
  expect(
    disputeClient(
      req('10.0.0.2', '203.0.113.99, 192.0.2.1, 10.1.0.2'),
      '10.0.0.0/8',
    ),
  ).toBe('192.0.2.1');
  expect(disputeClient(req('192.0.2.1', '203.0.113.99'), '10.0.0.0/8')).toBe(
    '192.0.2.1',
  );
  expect(disputeClient(req('::1', '2001:0db8:0:0::1'), '::1')).toBe(
    '2001:db8::1',
  );
});
it('takes the address the edge wrote, even one in a trusted range', () => {
  // Cloudflare Workers call from an address in Cloudflare's own ranges.
  const worker = '2a06:98c0:3600::103';
  const hops = '10.42.0.0/16,172.64.0.0/13,2a06:98c0::/29';
  for (const sent of ['', '203.0.113.1, ', '203.0.113.2, 172.68.0.9, '])
    expect(
      disputeClient(req('10.42.0.5', `${sent}${worker}, 172.68.0.1`), hops),
    ).toBe(worker);
  expect(
    disputeClient(
      req('10.42.0.5', '203.0.113.1, 198.51.100.7, 172.68.0.1, 10.42.0.9'),
      hops,
    ),
  ).toBe('198.51.100.7');
  // The edge itself is never the client.
  expect(() => disputeClient(req('10.42.0.5', '172.68.0.1'), hops)).toThrow();
});
it('fails closed on missing/malformed trusted forwarding or unsafe configuration', () => {
  for (const trusted of ['garbage', '0.0.0.0/0', '::/0', '10.0.0.0/99'])
    expect(() =>
      disputeClient(req('10.0.0.2', '192.0.2.1'), trusted),
    ).toThrow();
  expect(() => disputeClient(req('10.0.0.2'), '10.0.0.0/8')).toThrow();
  expect(() =>
    disputeClient(req('10.0.0.2', 'not-an-ip'), '10.0.0.0/8'),
  ).toThrow();
  expect(() =>
    disputeClient(req('10.0.0.2', '10.1.1.1'), '10.0.0.0/8'),
  ).toThrow();
});
it('parses the trusted-proxy list once and refuses malformed or unsafe entries', () => {
  expect(trustedProxies('10.0.0.0/8, ::1').check('10.2.3.4')).toBe(true);
  for (const bad of ['garbage', '0.0.0.0/0', '10.0.0.0/8/1', '10.0.0.0/x'])
    expect(() => trustedProxies(bad)).toThrow();
});
it('buckets IPv6 clients by /64 so rotating interface identifiers shares one quota', () => {
  expect(disputeClientBucket('2001:db8:1:2:aaaa::1')).toBe(
    disputeClientBucket('2001:db8:1:2:ffff:ffff:ffff:ffff'),
  );
  expect(disputeClientBucket('2001:db8:1:2::1')).not.toBe(
    disputeClientBucket('2001:db8:1:3::1'),
  );
  expect(disputeClientBucket('::1')).toBe('0:0:0:0::/64');
  expect(disputeClientBucket('64:ff9b::192.0.2.1')).toBe('64:ff9b:0:0::/64');
  expect(disputeClientBucket('192.0.2.1')).toBe('192.0.2.1');
});
