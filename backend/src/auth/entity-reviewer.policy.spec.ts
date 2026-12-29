import { expect, it } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { bech32 } from 'bech32';
import {
  EntityReviewerPolicy,
  type EntityReviewerLists,
} from './entity-reviewer.policy';
import deploymentReviewers from './entity-reviewers.json';

const stake = (header: number, prefix = 'stake_test') =>
  bech32.encode(
    prefix,
    bech32.toWords(Uint8Array.from([header, ...new Array<number>(28).fill(1)])),
  );
const policy = (network: string, lists?: EntityReviewerLists) =>
  new EntityReviewerPolicy(
    { get: () => network } as unknown as ConfigService,
    lists,
  );

it('ships the three named mainnet reviewers, no test-network reviewers, and canonicalizes sign-in spellings', () => {
  expect([...deploymentReviewers.mainnet].sort()).toEqual([
    'stake1u8rgnacfn6lfsd46ky4y5z3h6n7espfukj0dh74yvtcutfsnu8vpy',
    'stake1u9et844esfayckmnr7wv3ushuh75l2ytp6x935s42yavr8qzuj4sj',
    'stake1u9lj53gy6v0fx6lqvjzeuuq2fkwlr4stnsdgkf56vm6cw5qtfdmv3',
  ]);
  expect(deploymentReviewers.preview).toEqual([]);
  expect(deploymentReviewers.preprod).toEqual([]);
  for (const address of deploymentReviewers.mainnet) {
    expect(policy('mainnet').authorize(address.toUpperCase())).toEqual({
      stakeKey: address,
      network: 'mainnet',
    });
    expect(() => policy('preview').authorize(address)).toThrow('Not Found');
  }
});

it('fails closed on unknown networks, wrong network credentials, script/payment addresses and malformed configuration', () => {
  const address = stake(0xe0);
  const lists = { mainnet: [], preview: [address], preprod: [] };
  expect(policy('preview', lists).authorize(address).stakeKey).toBe(address);
  for (const invalid of [
    null,
    undefined,
    {},
    '',
    'not-an-address',
    stake(0xf0),
    stake(0x60, 'addr_test'),
  ]) {
    expect(() => policy('preview', lists).authorize(invalid)).toThrow(
      'Not Found',
    );
  }
  expect(() => policy('unknown', lists).authorize(address)).toThrow(
    'Not Found',
  );
  expect(() =>
    policy('mainnet', { ...lists, mainnet: [address] }).authorize(address),
  ).toThrow('Not Found');
  expect(() =>
    policy('preview', { ...lists, preview: [address, 'broken'] }).authorize(
      address,
    ),
  ).toThrow('Not Found');
});
