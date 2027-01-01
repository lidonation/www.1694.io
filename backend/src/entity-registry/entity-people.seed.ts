import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import {
  entityId,
  entitySlugSchema,
  httpUrl,
  inOrder,
  linkedSource,
  OUT_OF_ORDER,
  period,
  refuseDuplicates,
} from './entity-registry.schema';
import { ENTITY_CATALOGUE_LOCK_SQL } from './entity-registry.seed';

/** In any script, and with the @ written as it is inside a web address. */
const EMAIL = /[\p{L}\p{N}_.+-](?:@|%40)[\p{L}\p{N}-]+\.\p{L}/iu;

/** Only a name, public roles, public links and sources. Any other field is refused. */
const person = z
  .strictObject({
    id: z.string().regex(/^per_[a-f0-9]{16}$/),
    slug: entitySlugSchema,
    name: z.string().trim().min(1).max(200),
    /** The funded entity that is this person. */
    entityId: entityId.optional(),
    links: z
      .array(
        z.strictObject({
          url: httpUrl.regex(/^\S+$/, 'A link has no space'),
          ...linkedSource,
        }),
      )
      .optional(),
    roles: z
      .array(
        z
          .strictObject({
            entityId,
            kind: z.enum([
              'founder',
              'executive_lead',
              'board_member',
              'proposal_lead',
            ]),
            ...period,
            ...linkedSource,
          })
          .refine(inOrder, OUT_OF_ORDER),
      )
      .min(1),
  })
  .refine(
    (p) => !EMAIL.test(JSON.stringify(p)),
    'An email address is never stored',
  );

const peopleSchema = z
  .strictObject({ people: z.array(person).min(1) })
  .superRefine(({ people }, ctx) => {
    const unique = refuseDuplicates(ctx);
    unique(
      people.map((p) => p.id),
      'person id',
    );
    unique(
      people.map((p) => p.slug),
      'person slug',
    );
    unique(
      people.map((p) => p.entityId).filter((id) => id !== undefined),
      'entity of a person',
    );
    for (const { id, links = [], roles } of people) {
      unique(
        links.map((l) => l.url),
        `link of ${id}`,
      );
      unique(
        roles.map((r) => `${r.entityId} ${r.kind}`),
        `role of ${id}`,
      );
    }
  });
type Person = z.infer<typeof person>;

/** The parser's own message can quote the file, and so a name. */
export function parsePeople(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('The people file is not valid JSON');
  }
}

export const validatePeople = (input: unknown) => peopleSchema.parse(input);

/** The entity that is this person, or null once it was merged into an entity that is not one. */
async function personEntity(manager: EntityManager, id: string | undefined) {
  if (!id) return null;
  const [found] = await manager.query<
    { kind: string; current: string; currentKind: string }[]
  >(
    `SELECT e.kind,c.id AS current,c.kind AS "currentKind"
    FROM entities e JOIN entities c ON c.id=entity_current(e.id) WHERE e.id=$1`,
    [id],
  );
  if (found?.kind !== 'person')
    throw new Error(`The entity ${id} is not a person`);
  return found.currentKind === 'person' ? found.current : null;
}

async function insertPersonRecords(
  manager: EntityManager,
  { id, links = [], roles }: Person,
) {
  const [unknown] = await manager.query<{ entityId: string }[]>(
    `SELECT r."entityId" FROM jsonb_to_recordset($1::jsonb) r("entityId" text)
    WHERE NOT EXISTS(SELECT 1 FROM entities WHERE id=r."entityId")`,
    [JSON.stringify(roles)],
  );
  if (unknown)
    throw new Error(
      `${id} has a role at the unknown entity ${unknown.entityId}`,
    );
  const addedLinks = await manager.query<unknown[]>(
    `INSERT INTO person_links(person_id,url,basis,recorded_on,evidence)
    SELECT $1,l.url,l.basis,l."recordedOn",l.evidence
    FROM jsonb_to_recordset($2::jsonb) l(url text,basis text,"recordedOn" date,evidence text)
    ON CONFLICT DO NOTHING RETURNING 1`,
    [id, JSON.stringify(links)],
  );
  const addedRoles = await manager.query<unknown[]>(
    `INSERT INTO person_roles(person_id,entity_id,kind,started_on,ended_on,basis,recorded_on,evidence)
    SELECT $1,entity_current(r."entityId"),r.kind,r."startedOn",r."endedOn",r.basis,r."recordedOn",r.evidence
    FROM jsonb_to_recordset($2::jsonb) r("entityId" text,kind text,"startedOn" date,"endedOn" date,basis text,"recordedOn" date,evidence text)
    ON CONFLICT DO NOTHING RETURNING 1`,
    [id, JSON.stringify(roles)],
  );
  return addedLinks.length + addedRoles.length;
}

/**
 * Loads people inside the caller's transaction. A person already stored only gains what they
 * lack, and one who was removed is skipped. Messages name the id, never the person.
 */
export async function seedPeople(manager: EntityManager, input: unknown) {
  const { people } = validatePeople(input);
  await manager.query(ENTITY_CATALOGUE_LOCK_SQL);
  const removed = new Set(
    (
      await manager.query<{ person_id: string }[]>(
        'SELECT person_id FROM removed_people',
      )
    ).map((row) => row.person_id),
  );
  const result = { created: 0, added: 0, skipped: 0 };
  for (const p of people) {
    if (removed.has(p.id)) {
      result.skipped++;
      continue;
    }
    const entity = await personEntity(manager, p.entityId);
    const found = await manager.query<
      { id: string; slug: string; name: string }[]
    >('SELECT id,slug,name FROM people WHERE id=$1 OR slug=$2', [p.id, p.slug]);
    const other = found.find(({ id }) => id !== p.id);
    if (other) throw new Error(`${p.id} has the address of ${other.id}`);
    const [stored] = found;
    if (!stored) {
      await manager.query(
        'INSERT INTO people(id,slug,name,entity_id) VALUES($1,$2,$3,$4)',
        [p.id, p.slug, p.name, entity],
      );
      await insertPersonRecords(manager, p);
      result.created++;
      continue;
    }
    if (stored.slug !== p.slug || stored.name !== p.name)
      throw new Error(`${p.id} is already used for another person`);
    const [, linked] = await manager.query<[unknown[], number]>(
      'UPDATE people SET entity_id=$2 WHERE id=$1 AND entity_id IS NULL AND $2::text IS NOT NULL',
      [p.id, entity],
    );
    result.added += linked + (await insertPersonRecords(manager, p));
  }
  return result;
}

/** Deletes the person, their roles and links. Only the id and the date stay, for `seedPeople` to skip. */
export async function removePerson(
  manager: EntityManager,
  id: string,
): Promise<'removed' | 'already removed'> {
  await manager.query(ENTITY_CATALOGUE_LOCK_SQL);
  const [, deleted] = await manager.query<[unknown[], number]>(
    'DELETE FROM people WHERE id=$1',
    [id],
  );
  if (deleted) {
    await manager.query('INSERT INTO removed_people(person_id) VALUES($1)', [
      id,
    ]);
    return 'removed';
  }
  const before = await manager.query<unknown[]>(
    'SELECT 1 FROM removed_people WHERE person_id=$1',
    [id],
  );
  if (!before.length) throw new Error(`No person has the id ${id}`);
  return 'already removed';
}
