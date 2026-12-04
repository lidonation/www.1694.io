import { describe, expect, it, vi } from 'vitest';
import {
  readActionEntity,
  readProposalEntity,
} from './entity-attribution.reader';
const entity = {
  slug: 'example',
  name: 'Example',
  status: 'unclaimed',
  logo: null,
  tie: { basis: 'public_record', recordedOn: '2026-11-19' },
};
describe('record attribution (#500)', () => {
  it('returns an explicit null without a tie and retains the dated public summary', async () => {
    const db = {
      query: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ entity }]),
    };
    expect(
      await readActionEntity(db, 'mainnet', 'a'.repeat(64) + '#0'),
    ).toBeNull();
    expect(
      await readActionEntity(db, 'mainnet', 'a'.repeat(64) + '#0'),
    ).toEqual(entity);
  });
  it('does not silently choose between nonexclusive entity ties', async () => {
    const db = {
      query: vi
        .fn()
        .mockResolvedValue([
          { entity },
          { entity: { ...entity, slug: 'other' } },
        ]),
    };
    expect(
      await readActionEntity(db, 'mainnet', 'a'.repeat(64) + '#0'),
    ).toBeNull();
  });
  it.each([undefined, '', 'testnet', 'MAINNET'])(
    'does not guess a network from %s',
    async (network) => {
      const db = { query: vi.fn() };
      expect(
        await readActionEntity(db, network, 'a'.repeat(64) + '#0'),
      ).toBeNull();
      expect(
        await readProposalEntity(db, network, 'group/x/cycle/y', '1'),
      ).toBeNull();
      expect(db.query).not.toHaveBeenCalled();
    },
  );
  it('rejects malformed or incomplete public details instead of returning a missing field', async () => {
    const db = {
      query: vi.fn().mockResolvedValue([{ entity: { ...entity, name: null } }]),
    };
    await expect(
      readActionEntity(db, 'preview', 'a'.repeat(64) + '#0'),
    ).rejects.toThrow();
  });
});
