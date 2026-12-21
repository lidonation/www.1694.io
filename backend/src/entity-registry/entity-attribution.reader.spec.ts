import { ServiceUnavailableException } from '@nestjs/common';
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
        await readProposalEntity(db, network, ['group/x/cycle/y'], '1'),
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
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('queries the proposal tie by network, source and ID, and returns only public logo fields', async () => {
    const logo = {
      light: '/images/funding-groups/amaru-0.svg',
      dark: '/images/funding-groups/amaru-1.svg',
      icon: null,
      permission: 'Approved beside the name.',
    };
    const db = {
      query: vi.fn().mockResolvedValue([
        {
          entity: {
            ...entity,
            logo: {
              ...logo,
              sources: ['https://example.org/logo.svg'],
              fetchedAt: '2026-12-02',
              lightTreatment: 'Internal note',
              darkTreatment: 'Internal note',
            },
          },
        },
      ]),
    };
    expect(
      await readProposalEntity(db, 'preprod', ['group/x/cycle/y'], 'p-1'),
    ).toEqual({ ...entity, logo });
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('LIMIT 2'), [
      'preprod',
      ['group/x/cycle/y'],
      'p-1',
    ]);
  });
  it('finds a tie stored under the group slug or the group and cycle', async () => {
    const db = { query: vi.fn().mockResolvedValue([{ entity }]) };
    expect(
      await readProposalEntity(db, 'mainnet', ['x', 'group/x/cycle/y'], 'p-1'),
    ).toEqual(entity);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('t.proposal_source=ANY($2::text[])'),
      ['mainnet', ['x', 'group/x/cycle/y'], 'p-1'],
    );
  });
  it('counts one entity tied under both proposal sources once', async () => {
    const db = { query: vi.fn().mockResolvedValue([{ entity }]) };
    await readProposalEntity(db, 'mainnet', ['x', 'group/x/cycle/y'], 'p-1');
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('DISTINCT ON (t.entity_id)'),
      expect.any(Array),
    );
  });
});
