import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import initial from './data/public-record-2026-11-19.json';
import v2 from './data/public-record-2026-12-21.json';
import v3 from './data/public-record-2026-12-21-v3.json';
import drepLinks from './data/drep-links-2026-12-24.json';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';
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
  it('v2 keeps every live identity and ties off-chain proposals only through the group slug', () => {
    const c = validateEntityCatalogue(v2);
    const byId = new Map(c.entities.map((e) => [e.id, e]));
    for (const old of validateEntityCatalogue(initial).entities) {
      expect(byId.get(old.id)).toMatchObject({
        slug: old.slug,
        kind: old.kind,
      });
      expect(byId.get(old.id)?.actions).toHaveLength(old.actions.length);
    }
    expect(c.entities).toHaveLength(104);
    const proposals = c.entities.flatMap((e) => e.proposals);
    expect(proposals).toHaveLength(201);
    expect(new Set(proposals.map((p) => p.proposalSource))).toEqual(
      new Set(['intersect']),
    );
    expect(new Set(proposals.map((p) => p.network))).toEqual(
      new Set(['mainnet']),
    );
    const lido = byId.get('ent_lido_nation');
    expect(lido?.proposals.map((p) => p.proposalId)).toEqual([
      '69fbc8dd85ddd26899aaf207',
      'intersect-grants-2024-lidonation',
      'intersect-grants-2024-lidonation-2',
    ]);
    expect(
      byId.get('ent_2_lovelaces')?.proposals.map((p) => p.proposalId),
    ).toEqual(['69fbc8dd85ddd26899aaf207']);
  });
  it('v3 keeps every v2 entity unchanged and adds 24 projects that have no ties', () => {
    const before = validateEntityCatalogue(v2);
    const after = validateEntityCatalogue(v3);
    expect(after.version).not.toBe(before.version);
    expect(after.entities.slice(0, before.entities.length)).toEqual(
      before.entities,
    );
    const added = after.entities.slice(before.entities.length);
    expect(added).toHaveLength(24);
    expect(
      added.flatMap((e) => [...e.actions, ...e.proposals, ...e.groups]),
    ).toEqual([]);
    expect(
      added.every((e) => e.details.some((d) => d.field === 'website')),
    ).toBe(true);
  });
  it('the DRep links name catalogue entities, canonical IDs and dated evidence with its address', () => {
    const known = new Map(
      validateEntityCatalogue(v3).entities.map((e) => [e.id, e]),
    );
    const { entities } = validateEntityCatalogue(drepLinks);
    for (const { id, slug, kind, dreps } of entities) {
      expect(known.get(id)).toMatchObject({ slug, kind });
      expect(dreps).toHaveLength(1);
      expect(dreps[0].drepId).toBe(snapshotDrepAlias(dreps[0].drepId));
      expect(dreps[0]).toMatchObject({
        network: 'mainnet',
        recordedOn: '2026-12-24',
        evidence: expect.stringContaining('https://'),
      });
    }
  });
  it('v2 creates no entity for a person known only by a first name and initial', () => {
    const names = validateEntityCatalogue(v2).entities.map(
      (e) => e.details.find((d) => d.field === 'name')?.value,
    );
    expect(
      names.filter((n) => typeof n === 'string' && /^\S+ \S\.$/.test(n)),
    ).toEqual([]);
  });
  it('v2 keeps administrator roles where migration 1797001008000 set them', () => {
    const c = validateEntityCatalogue(v2);
    const roles = (id: string) =>
      new Set(c.entities.find((e) => e.id === id)?.actions.map((a) => a.role));
    expect(roles('ent_alphagrowth')).toEqual(new Set(['administrator']));
    expect(roles('ent_intersect')).toEqual(
      new Set(['administrator', 'recipient']),
    );
    expect(
      c.entities
        .find((e) => e.id === 'ent_intersect')
        ?.actions.filter((a) => a.role === 'recipient'),
    ).toHaveLength(5);
    expect(roles('ent_mlabs')).toEqual(new Set(['recipient']));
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
  it.each<[string, object, object?]>([
    ['a confirmed link without a reviewer', { reviewer: undefined }],
    ['a confirmed link without a date', { reviewedOn: undefined }],
    ['a suggested link with a reviewer', { status: 'suggested' }],
    ['a link without evidence', { evidence: ' ' }],
    ['a treasury award that is no action', { awardId: 'proposal-1' }],
    [
      'a Catalyst award outside mainnet',
      { awardSource: 'project_catalyst', network: 'preview' },
    ],
    ['an address for a repository', {}, { ref: 'https://github.com/a/b' }],
    ['an organisation as a repository', {}, { ref: 'pragma-org' }],
    ['two spellings of one repository', {}, { ref: 'Pragma-Org/amaru' }],
    ['a repository left out of a repository', {}, { leftOut: [] }],
    ['an unknown kind of work', {}, { kind: 'website' }],
  ])('refuses %s', (_, award, item = {}) => {
    const sourced = {
      basis: 'public_record',
      recordedOn: '2026-12-29',
      evidence: 'Own site',
    };
    const withWork = (a: object, i: object) => ({
      ...initial,
      entities: [
        {
          ...initial.entities[0],
          work: [
            {
              kind: 'github_repository',
              ref: 'pragma-org/amaru',
              ...sourced,
              awards: [
                {
                  network: 'mainnet',
                  awardSource: 'cardano_treasury',
                  awardId: initial.entities[0].actions[0].actionRef,
                  status: 'confirmed',
                  reviewer: 'Ada',
                  reviewedOn: '2026-12-30',
                  ...sourced,
                  ...a,
                },
              ],
              ...i,
            },
          ],
        },
      ],
    });
    expect(() => validateEntityCatalogue(withWork({}, {}))).not.toThrow();
    expect(() => validateEntityCatalogue(withWork(award, item))).toThrow();
  });
  it('refuses a repository that one entity both lists and leaves out', () => {
    const sourced = {
      basis: 'public_record',
      recordedOn: '2026-12-29',
      evidence: 'Own site',
    };
    const listing = (repository: string) => ({
      ...initial,
      entities: [
        {
          ...initial.entities[0],
          work: [
            {
              kind: 'github_organisation',
              ref: 'example',
              ...sourced,
              leftOut: [
                { repository, reason: 'Fork', recordedOn: '2026-12-29' },
              ],
            },
            { kind: 'github_repository', ref: 'example/tool', ...sourced },
          ],
        },
      ],
    });
    expect(() => validateEntityCatalogue(listing('a-fork'))).not.toThrow();
    expect(() => validateEntityCatalogue(listing('tool'))).toThrow(
      'both lists and leaves out example/tool',
    );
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
