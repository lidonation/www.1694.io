import { expect, test } from 'vitest';
import { drepLookupId } from '@/lib/drepLookupId';

const hash = '429b12461640cefd3a4a192f7c531d8f6c6d33610b727f481eb22d39';
const script =
  'drep_script1g2d3y3skgr806wj2ryhhc5ca3akx6vmppde87jq7kgknj5wf0ec';
const key = 'drep1g2d3y3skgr806wj2ryhhc5ca3akx6vmppde87jq7kgknjmv589e';

test.each([
  [
    'CIP-129 bech32 script',
    'drep1ydpfkyjxzeqvalf6fgvj7lznrk8kcmfnvy9hyl6gr6ez6wgsjaelx',
    script,
  ],
  ['CIP-129 hex script', `23${hash}`, script],
  ['CIP-129 hex key', `22${hash}`, key],
  ['CIP-105 script', script, script],
  ['CIP-105 key', key, key],
  ['bare key hash', hash, key],
  ['automatic option', 'drep_always_abstain', 'drep_always_abstain'],
])('keeps the credential type of a %s', (_, id, expected) => {
  expect(drepLookupId(id)).toBe(expected);
});
