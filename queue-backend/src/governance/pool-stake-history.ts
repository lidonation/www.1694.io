import { isAxiosError, type AxiosResponse } from 'axios';
import { ProviderDeferred, retryAfter } from '../blockfrost/request-budget';
import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { MAX_ADA_SUPPLY_LOVELACE } from '../common/ada-supply';
import { lastValueFrom } from 'rxjs';
import type { DataSource, EntityManager } from 'typeorm';

const PAGE_SIZE = 1000;
const MAX_MEMBERS = 100_000;
export interface StakeEpochSnapshot {
  body: 'drep' | 'spo';
  epoch: number;
  expectedMembers: number;
  source: string;
  members: Array<{
    voter: string;
    amountLovelace: string;
    active: boolean;
    defaultVote: 'none' | 'abstain' | 'no_confidence' | null;
  }>;
}
/** Every koios.rest host is a public instance; a trailing dot must not bypass the check. */
function isPublicKoios(hostname: string): boolean {
  const host = hostname.replace(/\.$/, '');
  return host === 'koios.rest' || host.endsWith('.koios.rest');
}
function validAmount(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 17 &&
    /^\d+$/.test(value) &&
    BigInt(value) <= MAX_ADA_SUPPLY_LOVELACE
  );
}
function validateSnapshot(snapshot: StakeEpochSnapshot): boolean {
  if (
    !['drep', 'spo'].includes(snapshot.body) ||
    !Number.isSafeInteger(snapshot.epoch) ||
    snapshot.epoch < 0 ||
    !Number.isSafeInteger(snapshot.expectedMembers) ||
    snapshot.expectedMembers < 0 ||
    snapshot.expectedMembers > MAX_MEMBERS ||
    snapshot.members.length !== snapshot.expectedMembers ||
    !snapshot.source.trim()
  )
    throw new Error('Invalid epoch snapshot');
  const seen = new Set<string>();
  let total = 0n;
  for (const member of snapshot.members) {
    if (
      !member.voter ||
      seen.has(member.voter) ||
      !validAmount(member.amountLovelace) ||
      typeof member.active !== 'boolean' ||
      ![null, 'none', 'abstain', 'no_confidence'].includes(member.defaultVote)
    )
      throw new Error('Invalid epoch member');
    seen.add(member.voter);
    total += BigInt(member.amountLovelace);
  }
  if (total > MAX_ADA_SUPPLY_LOVELACE)
    throw new Error('Epoch stake exceeds supply');
  return snapshot.members.every((m) => m.defaultVote !== null);
}

/** Replays replace an incomplete epoch in one transaction; a complete epoch is immutable. */
export async function replaceStakeEpoch(
  db: DataSource | EntityManager,
  snapshot: StakeEpochSnapshot,
): Promise<void> {
  const complete = validateSnapshot(snapshot);
  await db.transaction(async (manager) => {
    const claimed: unknown[] = await manager.query(
      `INSERT INTO governance_stake_epochs
      (body, epoch_no, expected_members, complete, source) VALUES ($1,$2,$3,false,$4)
      ON CONFLICT (body, epoch_no) DO UPDATE SET expected_members=EXCLUDED.expected_members,
        source=EXCLUDED.source, captured_at=now()
      WHERE NOT governance_stake_epochs.complete RETURNING epoch_no`,
      [
        snapshot.body,
        snapshot.epoch,
        snapshot.expectedMembers,
        snapshot.source,
      ],
    );
    if (!claimed.length) return;
    await manager.query(
      'DELETE FROM governance_stake_epoch_members WHERE body=$1 AND epoch_no=$2',
      [snapshot.body, snapshot.epoch],
    );
    if (snapshot.members.length)
      await manager.query(
        `INSERT INTO governance_stake_epoch_members
      (body,epoch_no,voter,amount_lovelace,active,default_vote)
      SELECT $1,$2,* FROM UNNEST($3::text[],$4::bigint[],$5::boolean[],$6::text[])`,
        [
          snapshot.body,
          snapshot.epoch,
          snapshot.members.map((m) => m.voter),
          snapshot.members.map((m) => m.amountLovelace),
          snapshot.members.map((m) => m.active),
          snapshot.members.map((m) => m.defaultVote),
        ],
      );
    await manager.query(
      'UPDATE governance_stake_epochs SET complete=$3 WHERE body=$1 AND epoch_no=$2',
      [snapshot.body, snapshot.epoch, complete],
    );
  });
}

/** Native Koios only: never reuse the gateway's HTTP client or project ID. */
@Injectable()
export class PoolStakeHistory {
  constructor(
    private readonly config: ConfigService,
    private readonly http: HttpService,
  ) {}

  isConfigured(): boolean {
    return !!this.config.get<string>('KOIOS_POOL_HISTORY_URL')?.trim();
  }

  async read(epoch: number): Promise<StakeEpochSnapshot> {
    const base = this.config.get<string>('KOIOS_POOL_HISTORY_URL')?.trim();
    if (!base) throw new Error('Pool history is not configured');
    const url = new URL(base);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      base.includes('?') ||
      base.includes('#') ||
      isPublicKoios(url.hostname) ||
      !Number.isSafeInteger(epoch) ||
      epoch < 0
    )
      throw new Error(
        'Invalid pool history endpoint or epoch; use an indexing-capable same-network source',
      );
    const members: StakeEpochSnapshot['members'] = [];
    const seen = new Set<string>();
    let expected: number | null = null;
    do {
      const offset = members.length;
      let response: AxiosResponse<unknown>;
      try {
        response = await lastValueFrom(
          this.http.get<unknown>(
            `${base.replace(/\/+$/, '')}/pool_voting_power_history`,
            {
              params: {
                _epoch_no: epoch,
                offset,
                limit: PAGE_SIZE,
                order: 'pool_id_bech32.asc',
              },
              headers: { Prefer: 'count=exact' },
              timeout: 15000,
              maxContentLength: 4_000_000,
              maxRedirects: 0,
            },
          ),
        );
      } catch (error) {
        if (isAxiosError(error)) {
          const status = error.response?.status;
          const reason = status === 429 ? 'throttle' : 'transient';
          if (status === 429 || status === undefined || status >= 500) {
            throw new ProviderDeferred(
              'pool-history',
              reason,
              Math.max(
                Date.now() + 60000,
                retryAfter(
                  error.response?.headers['retry-after'],
                  Date.now(),
                ) ?? 0,
              ),
            );
          }
          if (status === 401 || status === 403)
            throw new ProviderDeferred(
              'pool-history',
              'authentication',
              Date.now() + 3600000,
            );
        }
        throw error;
      }
      const range: unknown = response.headers['content-range'];
      const match =
        typeof range === 'string' ? /^(\d+)-(\d+)\/(\d+)$/.exec(range) : null;
      if (!match || !Array.isArray(response.data))
        throw new Error('Missing exact pool history count');
      const [start, end, total] = match.slice(1).map(Number);
      if (
        !Number.isSafeInteger(total) ||
        total <= 0 ||
        total > MAX_MEMBERS ||
        start !== offset ||
        end !== offset + response.data.length - 1 ||
        response.data.length !== Math.min(PAGE_SIZE, total - offset) ||
        (expected !== null && expected !== total)
      )
        throw new Error('Short or changing pool history page');
      expected = total;
      for (const value of response.data as unknown[]) {
        if (!value || typeof value !== 'object')
          throw new Error('Invalid pool history row');
        const row = value as Record<string, unknown>;
        if (
          row.epoch_no !== epoch ||
          !validAmount(row.amount) ||
          typeof row.pool_id_bech32 !== 'string' ||
          !row.pool_id_bech32.startsWith('pool1')
        )
          throw new Error('Invalid pool history row');
        const hash = Ed25519KeyHash.from_bech32(row.pool_id_bech32);
        const voter = hash.to_bech32('pool');
        hash.free();
        if (voter !== row.pool_id_bech32 || seen.has(voter))
          throw new Error('Duplicate pool history');
        seen.add(voter);
        // Koios history does not return the historical reward-account delegation.
        members.push({
          voter,
          amountLovelace: row.amount,
          active: true,
          defaultVote: null,
        });
      }
    } while (members.length < expected);
    const snapshot: StakeEpochSnapshot = {
      body: 'spo',
      epoch,
      expectedMembers: expected,
      source: `${base.replace(/\/+$/, '')}/pool_voting_power_history`,
      members,
    };
    validateSnapshot(snapshot);
    return snapshot;
  }
}
