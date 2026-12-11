import { Logger } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { drepIdAliasKey } from '../governance/drep-stake.util';
import { ownedProfileIds } from '../common/profile-owner';
import type { NoteReader } from './note-access.types';

const logger = new Logger('NoteVisibility');
const publicAudience = ['everyone'];
const delegatorAudience = ['everyone', 'delegators'];
const ownerAudience = ['everyone', 'delegators', 'myself'];

/** The one audience matrix, shared by the timeline, list SQL and single-note decisions. */
function allowedVisibilities(owner: boolean, delegator: boolean): string[] {
  if (owner) return [...ownerAudience];
  if (delegator) return [...delegatorAudience];
  return [...publicAudience];
}

export function getNoteReadDecision(
  visibility: string,
  drepId: number,
  reader: NoteReader,
) {
  if (
    allowedVisibilities(
      reader.ownedDrepIds.includes(drepId),
      reader.delegatedDrepIds.includes(drepId),
    ).includes(visibility)
  )
    return 'readable';
  return visibility === 'delegators' ? 'for_delegators' : 'not_available';
}

/** A parenthesized SQL version of the same matrix. Apply before counting AND paging. */
export function noteVisibilityPredicate(reader: NoteReader, alias = 'note') {
  const visibility = `${alias}.visibility`;
  const drepId = `${alias}."drepId"`;
  return {
    sql: `(${visibility} = ANY(:publicAudience) OR (${drepId} = ANY(:ownedDrepIds) AND ${visibility} = ANY(:ownerAudience)) OR (${drepId} = ANY(:delegatedDrepIds) AND ${visibility} = ANY(:delegatorAudience)))`,
    parameters: {
      publicAudience: allowedVisibilities(false, false),
      ownerAudience: allowedVisibilities(true, false),
      delegatorAudience: allowedVisibilities(false, true),
      ownedDrepIds: reader.ownedDrepIds,
      delegatedDrepIds: reader.delegatedDrepIds,
    },
  };
}

/** Re-read claims and delegation. Notes supply a live lookup; the timeline retains its indexed source. */
export async function resolveNoteReader(
  db: DataSource | EntityManager,
  sessionStakeKey?: string,
  currentDelegation?: () => Promise<string | null>,
): Promise<NoteReader> {
  const reader: NoteReader = {
    ownedDrepIds: [],
    delegatedDrepIds: [],
    delegationCheckFailed: false,
  };
  if (!sessionStakeKey) return reader;
  try {
    reader.ownedDrepIds = await ownedProfileIds(db, sessionStakeKey);
  } catch (error) {
    logger.warn(
      `Reader ownership lookup failed; serving public notes only: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { ...reader, delegationCheckFailed: true };
  }
  try {
    const delegatedId = currentDelegation
      ? await currentDelegation()
      : (
          await db.query<{ drep_id: string | null }[]>(
            'SELECT drep_id FROM drep_delegators WHERE stake_address=$1 ORDER BY updated_at DESC,drep_id LIMIT 1',
            [sessionStakeKey],
          )
        )[0]?.drep_id;
    if (delegatedId) {
      const key = drepIdAliasKey(delegatedId);
      const profiles = await db.query<{ id: number }[]>(
        `
        SELECT DISTINCT s."drepId" AS id FROM signature s
        JOIN drep d ON d.id=s."drepId" AND d."deletedAt" IS NULL
        WHERE s.drep_bech32=$1 OR s.drep_bech32 IN
          (SELECT drep_id FROM dreps WHERE $2::text IS NOT NULL AND length(hex)>=56 AND lower(right(hex,56))=$2)`,
        [delegatedId, key.startsWith('hex:') ? key.slice(4) : null],
      );
      reader.delegatedDrepIds = profiles.map((row) => row.id);
    }
  } catch (error) {
    logger.warn(
      `Reader delegation lookup failed; delegator notes withheld: ${error instanceof Error ? error.message : String(error)}`,
    );
    reader.delegatedDrepIds = [];
    reader.delegationCheckFailed = true;
  }
  return reader;
}

/** Backward-compatible timeline contract; permission is still decided by the shared matrix. */
export async function resolveNoteVisibility(
  db: DataSource | EntityManager,
  drepIds: string[],
  sessionStakeKey?: string,
): Promise<string[]> {
  const reader = await resolveNoteReader(db, sessionStakeKey);
  // A failed delegation lookup withholds delegator notes only; ownership still counts.
  if (!reader.ownedDrepIds.length && !reader.delegatedDrepIds.length)
    return allowedVisibilities(false, false);
  try {
    const profiles = await db.query<{ id: number }[]>(
      'SELECT DISTINCT "drepId" AS id FROM signature WHERE drep_bech32=ANY($1::text[])',
      [drepIds],
    );
    return allowedVisibilities(
      profiles.some((row) => reader.ownedDrepIds.includes(row.id)),
      profiles.some((row) => reader.delegatedDrepIds.includes(row.id)),
    );
  } catch (error) {
    logger.warn(
      `Timeline profile lookup failed; serving public notes only: ${error instanceof Error ? error.message : String(error)}`,
    );
    return allowedVisibilities(false, false);
  }
}
