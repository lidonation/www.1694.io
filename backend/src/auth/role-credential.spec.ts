import { bech32 } from 'bech32';
import { expect, it } from 'vitest';
import { committeeHotKey, poolKey } from './role-credential';

const hash = Buffer.alloc(28, 7);
const encode = (prefix: string, bytes: Buffer) =>
  bech32.encode(prefix, bech32.toWords(bytes), 128);

it('reads a pool id as its cold key hash and refuses other ids', () => {
  expect(poolKey(encode('pool', hash))).toEqual({
    hash: hash.toString('hex'),
    script: false,
  });
  expect(poolKey(encode('pool', Buffer.alloc(29)))).toBeNull();
  expect(poolKey(encode('drep', hash))).toBeNull();
  expect(poolKey(encode('pool', hash).toUpperCase())).toBeNull();
  expect(poolKey('pool1notbech32')).toBeNull();
});

it('reads committee hot credentials in the CIP-129 and CIP-105 forms', () => {
  const key = { hash: hash.toString('hex'), script: false };
  const script = { hash: hash.toString('hex'), script: true };
  expect(
    committeeHotKey(encode('cc_hot', Buffer.concat([Buffer.from([2]), hash]))),
  ).toEqual(key);
  expect(committeeHotKey(encode('cc_hot', hash))).toEqual(key);
  expect(
    committeeHotKey(encode('cc_hot', Buffer.concat([Buffer.from([3]), hash]))),
  ).toEqual(script);
  expect(committeeHotKey(encode('cc_hot_script', hash))).toEqual(script);
  expect(
    committeeHotKey(
      encode('cc_hot', Buffer.concat([Buffer.from([0x12]), hash])),
    ),
  ).toBeNull();
  expect(committeeHotKey(encode('cc_cold', hash))).toBeNull();
});
