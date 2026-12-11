import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import initial from './data/public-record-2026-11-19.json';
import {
  validateEntityCatalogue,
  seedEntityCatalogue,
  entityCatalogueChecksum,
} from './entity-registry.seed';
import { EntityRecordsRepository } from './entity-records.repository';

describe('entity public-record catalogue', () => {
  it('pins historical bytes and preserves validated input exactly', () => {
    expect(
      createHash('sha256')
        .update(
          readFileSync(
            resolve(__dirname, 'data/public-record-2026-11-19.json'),
          ),
        )
        .digest('hex'),
    ).toBe('abdf53f8ee0044e59ab82564b0149fb240dafc867da18d419c0c877f7c395f30');
    expect(validateEntityCatalogue(initial)).toEqual(initial);
    expect(entityCatalogueChecksum(initial)).toBe(
      'f607e29db136d3dffd48dfdcbced31fa7ef6f72b4031ec62a09b7f43f4f2da0b',
    );
    const migration = readFileSync(
      resolve(__dirname, '../migrations/1796400000000-EntityRegistry.ts'),
      'utf8',
    );
    expect(migration).not.toMatch(
      /entity-registry\.(seed|schema)|entity-records\.repository/,
    );
  });
  it('seeds only four canonical, unclaimed identities with approved logos and real action references', () => {
    const c = validateEntityCatalogue(initial);
    expect(c.entities.map((e) => e.slug)).toEqual([
      'intersect',
      'amaru',
      'cardano-builder-dao',
      'alphagrowth',
    ]);
    expect(c.entities.map((e) => e.actions.length)).toEqual([78, 3, 2, 1]);
    expect(c.entities.flatMap((e) => e.proposals)).toEqual([]);
    expect(c.entities.flatMap((e) => e.dreps)).toEqual([]);
  });
  it.each([
    'date',
    'source',
    'kind',
    'duplicate-slug',
    'duplicate-detail',
    'logo',
    'basis',
    'network',
    'unknown-key',
    'url',
  ])('rejects invalid %s before starting a transaction', async (which) => {
    const c = structuredClone(initial);
    switch (which) {
      case 'date':
        c.entities[0].details[0].recordedOn = '2026-02-30';
        break;
      case 'source':
        c.entities[0].details[0].source = 'guessed';
        break;
      case 'kind':
        c.entities[0].kind = 'business';
        break;
      case 'duplicate-slug':
        c.entities[1].slug = c.entities[0].slug;
        break;
      case 'duplicate-detail':
        c.entities[0].details.push(c.entities[0].details[0]);
        break;
      case 'logo':
        c.entities[0].id = 'ent_someone_else';
        break;
      case 'basis':
        c.entities[0].actions[0].basis = 'inferred';
        break;
      case 'network':
        c.entities[0].actions[0].network = 'testnet';
        break;
      case 'unknown-key':
        Object.assign(c.entities[0], { status: 'claimed' });
        break;
      case 'url':
        c.entities[0].details.find((d) => d.field === 'website').value =
          'javascript:alert(1)';
        break;
    }
    const transaction = vi.fn();
    await expect(
      seedEntityCatalogue({ transaction } as never, c),
    ).rejects.toThrow();
    expect(transaction).not.toHaveBeenCalled();
  });
  it('repository exposes append, not update/delete, and refuses personally named authors', async () => {
    const query = vi.fn().mockResolvedValue([{ id: '1' }]);
    const repo = new EntityRecordsRepository({ query } as never);
    expect('update' in repo || 'delete' in repo || 'remove' in repo).toBe(
      false,
    );
    await expect(
      repo.append({
        entityId: 'ent_intersect',
        change: 'Changed name',
        author: 'Darlington',
      } as never),
    ).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
    await repo.append({
      entityId: 'ent_intersect',
      change: 'Changed name',
      author: 'The entity',
    });
    expect(query).toHaveBeenCalledOnce();
  });
});
