import { Logger } from '@nestjs/common';
import { z } from 'zod';
import type { DataSource } from 'typeorm';
import {
  DREP_DIRECTORY_PAGE_SIZE,
  type BlockfrostService,
} from '../blockfrost/blockfrost.service';
import { Drep } from '../entities/governance/drep.entity';
import {
  drepAliasKey,
  drepIdAliasKey,
  formatLovelaceAsAda,
  isVotingOption,
} from './drep-stake.util';

const DIRECTORY_MAX_PAGES = 50;
const DIRECTORY_READ_TIMEOUT_MS = 3_000;
const DIRECTORY_CACHE_MS = 5 * 60_000;
const DIRECTORY_RETRY_MS = 60_000;

// These fields are from the enriched db-sync list, not its plain v0 fallback.
const gatewayPage = z
  .array(
    z.object({
      drep_id: z
        .string()
        .regex(
          /^drep(?:_script)?1[a-z0-9]{1,80}$|^drep_always_(?:abstain|no_confidence)$/,
        ),
      hex: z.string().regex(/^(?:[a-f\d]{56}|2[23][a-f\d]{56})?$/),
      has_script: z.boolean(),
      amount: z.string().regex(/^\d{1,20}$/),
      retired: z.boolean(),
      metadata: z
        .object({
          url: z.string().min(1),
          hash: z.string().regex(/^[a-f\d]{64}$/),
          json_metadata: z.unknown(),
          error: z.unknown().optional(),
        })
        .nullable(),
    }),
  )
  .max(DREP_DIRECTORY_PAGE_SIZE);

type GatewayDrep = z.infer<typeof gatewayPage>[number];
const logger = new Logger('GatewayDRepDirectory');
const cache = new WeakMap<
  BlockfrostService,
  {
    value?: GatewayDrep[] | null;
    expiresAt: number;
    inFlight?: Promise<GatewayDrep[] | null>;
  }
>();

async function readDirectory(
  gateway: BlockfrostService,
): Promise<GatewayDrep[]> {
  const signal = AbortSignal.timeout(DIRECTORY_READ_TIMEOUT_MS);
  const result = new Map<string, GatewayDrep>();
  for (let page = 1; page <= DIRECTORY_MAX_PAGES; page++) {
    const rows = gatewayPage.parse(
      await gateway.readGatewayDrepDirectoryPage(page, signal),
    );
    for (const row of rows) {
      if (result.has(row.drep_id) || (!row.hex && !isVotingOption(row.drep_id)))
        throw new Error('Inconsistent gateway DRep list');
      result.set(row.drep_id, row);
    }
    if (rows.length < DREP_DIRECTORY_PAGE_SIZE && result.size) {
      return [...result.values()];
    }
    if (!result.size) break;
  }
  throw new Error('Gateway DRep list is empty or exceeds the directory limit');
}

function failureReason(error: unknown): string {
  if (error instanceof z.ZodError) return 'unexpected list shape';
  if (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'CanceledError')
  )
    return 'timed out';
  const status = (error as { response?: { status?: unknown } } | null)?.response
    ?.status;
  if (typeof status === 'number') return `status ${status}`;
  return error instanceof Error ? error.message : 'unknown error';
}

async function cachedDirectory(gateway: BlockfrostService) {
  if (!gateway.gatewayDrepDirectoryEnabled) return null;
  let entry = cache.get(gateway);
  if (!entry) {
    entry = { expiresAt: 0 };
    cache.set(gateway, entry);
  }
  if (entry.expiresAt > Date.now()) return entry.value;
  const current = entry;
  current.inFlight ??= readDirectory(gateway)
    .catch((error: unknown) => {
      if (current.value !== null) {
        logger.warn(
          `Enriched DRep list unavailable (${failureReason(error)}); using the indexed directory`,
        );
      }
      return null;
    })
    .then((value: GatewayDrep[] | null) => {
      current.value = value;
      current.expiresAt =
        Date.now() + (value ? DIRECTORY_CACHE_MS : DIRECTORY_RETRY_MS);
      return value;
    })
    .finally(() => {
      current.inFlight = undefined;
    });
  // An expired snapshot keeps serving until its refresh settles, so only a
  // cold or failed load makes a directory request wait on the gateway.
  return current.value ?? current.inFlight;
}

export const DREP_DIRECTORY_NAME_SQL = `COALESCE(drep.metadata->'json_metadata'->'body'->'givenName'->>'@value', drep.metadata->'json_metadata'->'body'->>'givenName', '')`;

export async function loadGatewayDirectoryRows(
  gateway: BlockfrostService,
  db: DataSource,
  search: string,
) {
  const snapshot = await cachedDirectory(gateway);
  if (!snapshot) return null;

  const indexed = await db.getRepository(Drep).find({
    select: {
      drepId: true,
      hex: true,
      isClaimed: true,
      voltaireDrepId: true,
      updatedAt: true,
      createdAt: true,
    },
    order: { updatedAt: 'DESC', drepId: 'ASC' },
  });
  const aliases = new Map<string, string>();
  const idsByKey = new Map<string, string[]>();
  const campaignByKey = new Map<string, Drep>();
  const latestByKey = new Map<string, Drep>();
  for (const row of indexed) {
    const key = drepAliasKey(row);
    aliases.set(row.drepId, key);
    if (!idsByKey.has(key)) idsByKey.set(key, []);
    idsByKey.get(key).push(row.drepId);
    if (!latestByKey.has(key)) latestByKey.set(key, row);
    if (row.isClaimed && !campaignByKey.has(key)) campaignByKey.set(key, row);
  }
  const rows = snapshot.map((row): Drep => {
    const key = drepAliasKey({ drepId: row.drep_id, hex: row.hex });
    aliases.set(row.drep_id, key);
    const campaign = campaignByKey.get(key);
    const local = latestByKey.get(key);
    return Object.assign(new Drep(), {
      drepId: row.drep_id,
      hex: row.hex,
      active: !row.retired,
      retired: row.retired,
      hasScript: row.has_script,
      votingPowerAda: formatLovelaceAsAda(BigInt(row.amount)),
      metadata: row.metadata,
      isClaimed: !!campaign,
      voltaireDrepId: campaign?.voltaireDrepId ?? null,
      createdAt: local?.createdAt ?? null,
      updatedAt: local?.updatedAt ?? null,
    });
  });
  const keyForId = (id: string) => {
    let key = aliases.get(id);
    if (key === undefined) {
      key = drepIdAliasKey(id);
      aliases.set(id, key);
    }
    return key;
  };
  const hasIndexedDRep = (id: string) => latestByKey.has(keyForId(id));
  if (!search) return { rows, keyForId, hasIndexedDRep };

  // Keep Postgres's ILIKE and pg_trgm semantics when the metadata is not local.
  const searchRows = rows.map((row) => ({
    drep_id: row.drepId,
    hex: row.hex,
    aliases: idsByKey.get(keyForId(row.drepId)) ?? [],
    metadata: {
      json_metadata: {
        body: { givenName: row.metadata?.json_metadata?.body?.givenName },
      },
    },
  }));
  const matches = await db.query<{ drep_id: string }[]>(
    `SELECT drep_id FROM jsonb_to_recordset($1::jsonb)
       AS drep(drep_id text, hex text, aliases text[], metadata jsonb)
     WHERE drep_id ILIKE $2 OR hex ILIKE $2
        OR EXISTS (SELECT 1 FROM unnest(aliases) AS alias(id) WHERE alias.id ILIKE $2)
        OR ${DREP_DIRECTORY_NAME_SQL} ILIKE $2 OR ${DREP_DIRECTORY_NAME_SQL} % $3`,
    [JSON.stringify(searchRows), `%${search}%`, search],
  );
  const matched = new Set(matches.map(({ drep_id }) => drep_id));
  return {
    rows: rows.filter((row) => matched.has(row.drepId)),
    keyForId,
    hasIndexedDRep,
  };
}
