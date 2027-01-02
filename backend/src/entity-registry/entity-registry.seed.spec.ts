import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import initial from './data/public-record-2026-11-19.json';
import v2 from './data/public-record-2026-12-21.json';
import v3 from './data/public-record-2026-12-21-v3.json';
import entityWork from './data/entity-work-2026-12-30.json';
import workAwards from './data/entity-work-awards-2026-12-30.json';
import grantAwards from './data/entity-work-awards-2026-12-31.json';
import projectVendors from './data/project-vendors-2027-01-02.json';
import projectWork from './data/entity-work-awards-2027-01-02.json';
import relationships from './data/entity-relationships-2026-12-31.json';
import drepLinks from './data/drep-links-2026-12-24.json';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';
import {
  validateEntityCatalogue,
  seedEntityCatalogue,
  entityCatalogueChecksum,
} from './entity-registry.seed';
import { TREASURY_AWARD, workTypeOf } from './entity-registry.schema';
import { EntityRecordsRepository } from './entity-records.repository';

type ListedEntity = { id: string; slug: string; kind: string };

function entitiesInCatalogues(skipped = ''): ListedEntity[] {
  const data = resolve(__dirname, 'data');
  return readdirSync(data)
    .filter((file) => file !== `${skipped}.json`)
    .flatMap((file) => {
      const { entities } = JSON.parse(
        readFileSync(resolve(data, file), 'utf8'),
      ) as { entities?: unknown };
      return Array.isArray(entities) ? (entities as ListedEntity[]) : [];
    });
}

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
  it('refuses work and "nothing found" of the same type on one entity', () => {
    const sourced = {
      basis: 'public_record',
      recordedOn: '2026-12-30',
      evidence: 'Own site',
    };
    const withBoth = (kind: string, ref: string, ...types: string[]) => ({
      ...initial,
      entities: [
        {
          ...initial.entities[0],
          work: [{ kind, ref, ...sourced }],
          nothingFound: types.map((type) => ({
            type,
            recordedOn: '2026-12-30',
            lookedIn: 'https://example.com',
          })),
        },
      ],
    });
    for (const [kind, ref, type, other] of [
      ['github_organisation', 'example', 'code', 'leaderboard_app'],
      ['github_repository', 'example/tool', 'code', 'leaderboard_app'],
      ['leaderboard_app', 'example', 'leaderboard_app', 'code'],
    ]) {
      expect(() =>
        validateEntityCatalogue(withBoth(kind, ref, other)),
      ).not.toThrow();
      expect(() => validateEntityCatalogue(withBoth(kind, ref, type))).toThrow(
        `has both ${type} and \\"nothing found\\" for it`,
      );
      expect(() =>
        validateEntityCatalogue(withBoth(kind, ref, other, other)),
      ).toThrow('Duplicate');
    }
  });
  it('keeps the checksum of every catalogue', () => {
    const checksums = {
      'amaru-contributors-2026-12-28':
        '5b42e5a520181ffbf7a95e8ea602f64d54c68cd8d67dbe2a1d8eefb205b35589',
      'amaru-logos-2026-12-28':
        '4cfc631602fe00e3b5aed0c59ce5c4f4b1ba26c5ecd0b006d08c718e9205d9e6',
      'builder-dao-members-2026-12-28':
        'cbd99cb420548b3488fd1328dfb26126ec6f14d97b5496667810fdf99c6dc30d',
      'draper-dragon-logo-2026-12-29':
        '8cde8dd2fd84390e5f3cd5babd26e4d7636b0f315f904e63c092994bea60485c',
      'drep-links-2026-12-24':
        'cd302af2291a07b26670703849f8172f91221028e67c8a8338d8b8d19b85254a',
      'entity-work-2026-12-30':
        '6aefbba5c63d0535410cde1d26b0af7536948f83499dddf1157fc33ec6d34d95',
      // Change this only until the file is merged; after that, corrections need a new file.
      'entity-relationships-2026-12-31':
        '33024273975bbbf2c24262f9d7b5f676f4ef7fca73b256be49a45e27f8af6c38',
      'entity-work-awards-2026-12-30':
        '0d7292c3e6f5c2cadd34f9665c05e9a82d2121276937afb5a21097520be2013c',
      'entity-work-awards-2026-12-31':
        '134662240ca87b6929e7ccd1480c6d620a1d2f12821f4c8d74e0f17e9357cd23',
      // Change these two only until the files are merged.
      'entity-work-awards-2027-01-02':
        '39dc2b543152b8eb955cbd4ace5017ba8e0c220186900baa24cbb1d62bbb603c',
      'project-vendors-2027-01-02':
        'df8d3f855826e56f41d44a9867c2ae5700145fa57d8f2483adb1c9320ec47e4b',
      'orion-fund-2026-12-29':
        '3abe8d7e85bdee467f17535445372a53d1a79d63fe52c4a92ef862e63577306b',
      'prime-grantees-2026-12-27':
        'c3bc05cc09f598e37430999ad21473f6d1f05b115727b5dadffa84f4004b8440',
      'public-record-2026-12-21-v3':
        'f55b87c6000c9fda0dac2b99e384c56faf9b41173fde59869f5b8ea4252f739e',
      'public-record-2026-12-21':
        'b94967976ae29f9688f31642aa69d6400f54c162363f2378663f1e0f59b58e79',
    };
    for (const [file, checksum] of Object.entries(checksums))
      expect(
        entityCatalogueChecksum(
          JSON.parse(
            readFileSync(resolve(__dirname, `data/${file}.json`), 'utf8'),
          ),
        ),
        file,
      ).toBe(checksum);
  });
  it.each([
    [workAwards.version, workAwards, []],
    [
      grantAwards.version,
      grantAwards,
      [
        'blockfrost/blockfrost-platform',
        'flux-point-labs/orynq-sdk',
        'intersectmbo/plutus',
        'jeluard/amaru-doctor',
        'plutonomicon/cardano-transaction-lib',
        'scalus3/scalus',
      ],
    ],
  ])(
    '%s links suggestions only, to work on record or listed here as new',
    (_, file, added) => {
      const onRecord = new Map(
        entityWork.entities.map((e) => [e.id, e.work ?? []]),
      );
      const isNew: string[] = [];
      for (const { id, slug, work = [] } of validateEntityCatalogue(file)
        .entities)
        for (const { kind, ref, shared, awards = [] } of work) {
          const record = onRecord
            .get(id)
            ?.find(
              (w) =>
                (w.kind === kind && w.ref === ref) ||
                (kind === 'github_repository' &&
                  w.kind === 'github_organisation' &&
                  w.ref === ref.split('/')[0]),
            ) as { shared?: boolean } | undefined;
          if (record) expect(!!shared, `${slug} ${ref}`).toBe(!!record.shared);
          else isNew.push(ref);
          expect(awards.length, `${slug} ${ref}`).toBeGreaterThan(0);
          for (const { status, evidence } of awards) {
            expect(status).toBe('suggested');
            expect(evidence).toMatch(/https:\/\//);
          }
        }
      expect(isNew.sort()).toEqual(added);
    },
  );
  it('the relationships catalogue joins known entities only, each with a source that names when it was read', () => {
    const known = new Map(
      entitiesInCatalogues(relationships.version).map(({ id, slug, kind }) => [
        id,
        { slug, kind },
      ]),
    );
    const links: string[] = [];
    for (const entry of validateEntityCatalogue(relationships).entities) {
      const { id, slug, kind, details, relationships: related = [] } = entry;
      expect({ slug, kind }, id).toEqual(known.get(id));
      expect(details.map((d) => d.field)).toEqual(['name']);
      for (const list of ['actions', 'proposals', 'groups', 'dreps'] as const)
        expect(entry[list], `${id} ${list}`).toEqual([]);
      expect(related.length, id).toBeGreaterThan(0);
      for (const r of related) {
        expect(known.has(r.of), r.of).toBe(true);
        expect(r.evidence).toMatch(/https:\/\/.*Read 2026-12-31\.$/);
        if (r.kind !== 'member')
          links.push(`${slug} ${r.kind} ${known.get(r.of)?.slug}`);
      }
    }
    expect(links.sort()).toEqual([
      'draper-dragon investor fluidtokens',
      'draper-dragon investor ikigai-technologies',
      'draper-dragon investor lava',
      'draper-dragon investor ledger',
      'draper-dragon investor maestro',
      'draper-dragon investor rare-network',
      'draper-dragon investor strike-finance',
      'emurgo investor maestro',
      'emurgo investor nmkr',
      'ensurable-systems subcontractor input-output',
      'eryx subcontractor input-output',
      'hlabs subcontractor input-output',
      'lantr subcontractor input-output',
      'midgard-labs subcontractor input-output',
      'no-witness-labs subcontractor input-output',
      'se7en-labs subcontractor input-output',
      'txpipe subcontractor input-output',
      'utxo-ag parent nmkr',
      'vacuumlabs subcontractor input-output',
    ]);
  });
  it('the work catalogue answers for code and apps of every entity, with evidence that can be opened', () => {
    const catalogue = validateEntityCatalogue(entityWork);
    const listed = new Map(catalogue.entities.map((e) => [e.id, e]));
    const later = new Map(projectVendors.entities.map((e) => [e.id, e]));
    for (const { id, slug, kind } of entitiesInCatalogues())
      expect(listed.get(id) ?? later.get(id), id).toMatchObject({ slug, kind });
    for (const { slug, work = [], nothingFound = [] } of catalogue.entities) {
      const found = work.map((w) => workTypeOf(w.kind));
      expect(
        [...new Set(found), ...nothingFound.map((n) => n.type)].sort(),
        slug,
      ).toEqual(['code', 'leaderboard_app']);
      for (const w of work) {
        expect(w.evidence, `${slug} ${w.ref}`).toMatch(/https:\/\/\S+\.\S+/);
        // Which award paid for the work is checked by a person, one by one (#894).
        expect(w.awards, `${slug} ${w.ref}`).toBeUndefined();
      }
    }
  });
  it('the vendors added in 2027 have an answer for code and apps too', () => {
    const files = [projectVendors, projectWork].map(validateEntityCatalogue);
    for (const { id, actions } of projectVendors.entities) {
      expect(actions.map((a) => a.role)).toEqual(['recipient']);
      const answers = files
        .flatMap((file) => file.entities.filter((e) => e.id === id))
        .flatMap(({ work = [], nothingFound = [] }) => [
          ...work.map((w) => workTypeOf(w.kind)),
          ...nothingFound.map((n) => n.type),
        ]);
      expect(answers.sort(), id).toEqual(['code', 'leaderboard_app']);
    }
  });
  it('the links of 2027 confirm every suggested treasury link, and name a source and a reviewer', () => {
    const links = (...files: unknown[]) =>
      files.flatMap((file) =>
        validateEntityCatalogue(file).entities.flatMap(({ id, work = [] }) =>
          work.flatMap(({ kind, ref, awards = [] }) =>
            awards.map((a) => ({
              ...a,
              name: [id, kind, ref, a.awardSource, a.awardId].join(' '),
            })),
          ),
        ),
      );
    const earlier = links(workAwards, grantAwards);
    const treasury = earlier.filter((l) => l.awardSource === TREASURY_AWARD);
    const now = links(projectWork);
    expect(treasury).toHaveLength(56);
    expect(
      now
        .filter((l) => l.reviewer === 'Darlington')
        .map((l) => l.name)
        .sort(),
    ).toEqual(treasury.map((l) => l.name).sort());
    for (const { name, status, evidence } of now) {
      expect(evidence, name).toMatch(/https:\/\//);
      expect(evidence.endsWith('Not yet checked by a person.'), name).toBe(
        status === 'suggested',
      );
    }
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
