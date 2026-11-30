import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { bech32 } from 'bech32';
import { DRepRepository } from './dRep.repository';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';

const id = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 1)));
const alias = bech32.encode(
  'drep',
  bech32.toWords(Buffer.concat([Buffer.from([0x22]), Buffer.alloc(28, 1)])),
);
function fixture() {
  const findOne = vi.fn().mockResolvedValue(null);
  const getMany = vi.fn().mockResolvedValue([{ drepId: alias }]);
  const getOne = vi.fn().mockResolvedValue({ drepId: alias });
  const builder = {
    where: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    getMany,
    getOne,
  };
  const db = {
    createEntityManager: () => ({}),
    getRepository: () => ({ findOne, createQueryBuilder: () => builder }),
  };
  const repo = new DRepRepository(
    db as unknown as DataSource,
    {} as BlockfrostService,
  );
  return { repo, findOne, getMany, getOne };
}
describe('DRep alias lookup failure semantics', () => {
  it('keeps all aliases and tolerates undecodable IDs without inventing aliases', async () => {
    const { repo, getMany } = fixture();
    expect(await repo.getAllDrepIds(id)).toEqual([id, alias]);
    getMany.mockClear();
    expect(await repo.getAllDrepIds('not-bech32')).toEqual(['not-bech32']);
    expect(getMany).not.toHaveBeenCalled();
  });
  it('does not turn a failed alias query into a partial alias set', async () => {
    const { repo, getMany } = fixture();
    const error = new Error('alias database unavailable');
    getMany.mockRejectedValue(error);
    await expect(repo.getAllDrepIds(id)).rejects.toBe(error);
  });
  it('does not turn a failed canonical fallback into confirmed absence', async () => {
    const { repo, getOne } = fixture();
    const error = new Error('canonical database unavailable');
    getOne.mockRejectedValue(error);
    await expect(repo.resolveDrepId(id)).rejects.toBe(error);
  });
  it('looks a DRep ID up literally, never as a LIKE wildcard pattern', async () => {
    const { repo, findOne } = fixture();
    await repo.resolveDrepId(' drep1%_ ');
    const [[options]] = findOne.mock.calls as [
      [{ where: { drepId: { type: string; value: string } } }],
    ];
    expect(options.where.drepId).toMatchObject({
      type: 'ilike',
      value: 'drep1\\%\\_',
    });
  });
});
