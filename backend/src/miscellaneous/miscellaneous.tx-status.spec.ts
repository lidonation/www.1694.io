import { describe, expect, it, vi } from 'vitest';
import { HttpException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { ProviderDeferred } from 'src/blockfrost/request-budget';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { KoiosService } from 'src/koios/koios.service';
import type { GatewayActions } from 'src/governance/gateway-actions';
import { MiscellaneousService } from './miscellaneous.service';

const hash = 'ab'.repeat(32);
const block = 'cd'.repeat(32);
const onChain = {
  hash,
  block,
  block_height: 100,
  block_time: 1_798_000_000,
  fees: '170000',
};

function setup(tx: unknown = onChain, tip: unknown = { height: 100 }) {
  const answer = (value: unknown) =>
    value instanceof Error
      ? vi.fn().mockRejectedValue(value)
      : vi.fn().mockResolvedValue(value);
  const chain = { getTransaction: answer(tx), getLatestBlock: answer(tip) };
  const service = new MiscellaneousService(
    {} as DataSource,
    chain as unknown as BlockfrostService,
    {} as KoiosService,
    {} as GatewayActions,
  );
  return { service, chain };
}

describe('MiscellaneousService.transactionStatus', () => {
  it.each([
    ['the tip block', 100, 1],
    ['19 blocks later', 119, 20],
    ['a tip read that lags the transaction', 99, 1],
  ])('counts confirmations at %s', async (_, height, confirmations) => {
    const { service } = setup(onChain, { height });
    await expect(service.transactionStatus(hash)).resolves.toEqual({
      state: 'on_chain',
      block: { hash: block, height: 100, time: 1_798_000_000 },
      confirmations,
    });
  });

  it('reads the transaction live, so a rollback is seen', async () => {
    const { service, chain } = setup();
    await service.transactionStatus(hash);
    expect(chain.getTransaction).toHaveBeenCalledWith(hash, true);
  });

  it('reports not found only for a provider 404', async () => {
    const { service, chain } = setup(new HttpException('missing', 404));
    await expect(service.transactionStatus(hash)).resolves.toEqual({
      state: 'not_found',
    });
    expect(chain.getLatestBlock).not.toHaveBeenCalled();
  });

  it.each([
    ['a timeout', new Error('timeout'), undefined],
    [
      'a throttle',
      new ProviderDeferred('shared', 'throttle', 1, 429),
      undefined,
    ],
    ['a refused read', new HttpException('rejected', 400), undefined],
    ['a missing tip', onChain, new HttpException('missing', 404)],
    ['another transaction', { ...onChain, hash: 'ef'.repeat(32) }, undefined],
    ['a malformed block', { ...onChain, block_height: null }, undefined],
    ['a malformed tip', onChain, { height: 'soon' }],
  ])('answers 503 for %s', async (_, tx, tip) => {
    const { service } = setup(tx, tip ?? { height: 100 });
    await expect(service.transactionStatus(hash)).rejects.toMatchObject({
      status: 503,
    });
  });
});
