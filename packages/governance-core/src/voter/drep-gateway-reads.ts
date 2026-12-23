import { HttpException, Injectable } from '@nestjs/common';
import { bech32 } from 'bech32';
import { z } from 'zod';
import { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../../action-surveys/shared/gateway-governance';
import { mapBounded } from '../governance/gateway-actions';
import { drepIdAliasKey, isVotingOption } from '../governance/drep-stake.util';
import { normalizeJSONld } from '../common/normalizeJSONld';
import type { ChainCertificate } from './chain-history.types';

/**
 * How complete delegation history is. The delegations route does not list stake
 * deregistrations yet, so a period may appear to outlast one; once it does,
 * this becomes `{ coverage: 'complete', reason: null }`.
 */
export const DELEGATION_HISTORY_COVERAGE = {
  coverage: 'observed',
  reason: 'deregistrations_unavailable',
} as const;

const NAME_TTL_MS = 10 * 60_000;
const PAGE = 100;
const MAX_PAGES = 200;
/**
 * DReps whose name is held in memory. Impact pages accept any DRep ID, so the
 * oldest entry makes room rather than letting the map grow per ID asked.
 */
export const MAX_HELD_DREPS = 2048;

/** Sets `key` as the newest entry, dropping the oldest when the map is full. */
function hold<V>(map: Map<string, V>, key: string, value: V): void {
  map.delete(key);
  if (map.size >= MAX_HELD_DREPS) map.delete(map.keys().next().value);
  map.set(key, value);
}

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const count = z.number().int().nonnegative();
const delegationRow = z.object({
  kind: z.string(),
  delegated_to: z.string().min(1).nullable(),
  tx_hash: hash,
  epoch: count,
  slot: count,
  at: z.string().min(1),
});

/** One DRep vote as cast on chain; a later vote on the same action replaces it. */
export interface DrepVote {
  /** `<action tx hash>#<index>` */
  action: string;
  drep_id: string;
  chain_id: string;
  tx_hash: string;
  index: number;
  slot: string;
  epoch: number;
  timestamp: string;
  vote: 'yes' | 'no' | 'abstain';
}

type GatewayReader = Pick<BlockfrostService, 'readGatewayGovernance'>;

/** The 28-byte credential behind a DRep ID, or null for an automatic option. */
export function credentialHex(drepId: string): string | null {
  const key = drepIdAliasKey(drepId);
  return key.startsWith('hex:') ? key.slice(4) : null;
}

export function drepHasScript(drepId: string): boolean {
  if (drepId.startsWith('drep_script1')) return true;
  try {
    const bytes = Buffer.from(
      bech32.fromWords(bech32.decode(drepId, 128).words),
    );
    return bytes.length === 29 && (bytes[0] & 0x0f) === 3;
  } catch {
    return false;
  }
}

/** Every DRep delegation certificate of a stake address, in ledger order. */
export async function readDelegationCertificates(
  chain: GatewayReader,
  address: string,
): Promise<ChainCertificate[]> {
  const route = `stake/${address}/delegations`;
  const rows: z.infer<typeof delegationRow>[] = [];
  let after: string | null = null;
  for (let page = 0; page === 0 || after; page++) {
    if (page >= MAX_PAGES) throw new GatewayGovernanceUnavailable(route, null);
    let answer: Awaited<ReturnType<GatewayReader['readGatewayGovernance']>>;
    try {
      answer = await chain.readGatewayGovernance<unknown>(route, {
        limit: PAGE,
        ...(after ? { after } : {}),
      });
    } catch (error) {
      if (
        page === 0 &&
        error instanceof GatewayGovernanceUnavailable &&
        error.status === 404
      )
        return [];
      throw error;
    }
    rows.push(...z.array(delegationRow).parse(answer.data));
    after = answer.next_cursor ?? null;
  }
  const perTx = new Map<string, number>();
  return rows
    .filter((row) => row.kind === 'drep' || row.kind === 'deregistration')
    .map((row): ChainCertificate => {
      const position = perTx.get(row.tx_hash) ?? 0;
      perTx.set(row.tx_hash, position + 1);
      const certificate = {
        tx_hash: row.tx_hash,
        cert_index: position,
        slot: String(row.slot),
        epoch: row.epoch,
        timestamp: new Date(row.at).toISOString(),
      };
      if (row.kind === 'deregistration')
        return {
          ...certificate,
          event_type: 'deregistration',
          drep_id: null,
          chain_id: null,
        };
      const automatic = isVotingOption(row.delegated_to);
      const chainId = automatic ? null : credentialHex(row.delegated_to ?? '');
      if (!row.delegated_to || (!automatic && !chainId))
        throw new GatewayGovernanceUnavailable(route, 200);
      return {
        ...certificate,
        event_type: 'delegation',
        drep_id: row.delegated_to,
        chain_id: chainId,
      };
    });
}

/**
 * DRep names read from the Cardano gateway and held in memory for a few
 * minutes. Votes are not read here: Impact asks the gateway for just the page
 * it shows (`direct-impact-votes.ts`, `stake-impact-votes.ts`).
 */
@Injectable()
export class DrepGatewayReads {
  private readonly nameMemo = new Map<
    string,
    { until: number; value: string | null }
  >();

  constructor(private readonly chain: BlockfrostService) {}

  /** Given names by DRep ID; one that cannot be read is null. */
  async names(ids: string[]): Promise<Map<string, string | null>> {
    const unique = [...new Set(ids)];
    const values = await mapBounded(unique, (id) => this.name(id));
    return new Map(unique.map((id, i) => [id, values[i]]));
  }

  private async name(id: string): Promise<string | null> {
    if (isVotingOption(id)) return null;
    const memo = this.nameMemo.get(id);
    if (memo && Date.now() < memo.until) return memo.value;
    let value: string | null = null;
    try {
      const metadata = (await this.chain.getDRepMetadata(id)) as {
        json_metadata?: { body?: { givenName?: unknown } };
      } | null;
      const body = await normalizeJSONld(metadata?.json_metadata?.body ?? {});
      const given = body.givenName;
      value = typeof given === 'string' && given.trim() ? given.trim() : null;
    } catch (error) {
      if (!(error instanceof HttpException && error.getStatus() === 404))
        return null;
    }
    hold(this.nameMemo, id, { until: Date.now() + NAME_TTL_MS, value });
    return value;
  }
}
