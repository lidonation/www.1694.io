import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { EkklesiaClient } from '../budget-upstream/ekklesia.client';
import type { UpstreamCache } from '../budget-upstream/upstream-http';
import type { CycleKey } from './budget-upstream-sync.read';
import { ClosePowersReader } from './close-powers.reader';
import { errorSummary } from './upstream-error';
import {
  canonicalJson,
  certification,
  legacyFinal,
  normalizePowers,
  type CertificationRow,
  type FinalVoterPass,
  type FreezeBallot,
} from './certified-freeze.contract';

type Source = {
  ballot_id: string;
  ballot_voting: Omit<FreezeBallot, 'id'> & { start: string | null };
  voter_sync: { final?: FinalVoterPass; scope: string } | null;
  last_error: string | null;
  state: string;
};

@Injectable()
export class CertifiedFreezeStore {
  private readonly logger = new Logger(CertifiedFreezeStore.name);

  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly ekklesia: EkklesiaClient,
    private readonly powers: ClosePowersReader,
  ) {}

  // The upstream tables already have source-locking immutability triggers; keep one copy.
  // A refused or failed freeze is recorded on the source, whichever worker asked.
  async freeze(cycle: CycleKey) {
    try {
      return await this.seal([cycle.group_slug, cycle.cycle_slug]);
    } catch (error) {
      await this.db.query(
        `UPDATE budget_upstream_source SET last_error=$3
        WHERE group_slug=$1 AND cycle_slug=$2 AND frozen_at IS NULL`,
        [cycle.group_slug, cycle.cycle_slug, errorSummary(error)],
      );
      throw error;
    }
  }

  private async seal(key: string[]) {
    const candidate = await this.eligible(this.db, key);
    if (!candidate) return false;
    const capture = candidate.live
      ? await this.powers.read().catch((error: unknown) => {
          this.logger.warn(
            `Freezing ${key.join('/')} without gateway DRep powers: ${errorSummary(error)}`,
          );
          return null;
        })
      : null;
    return this.db.transaction(async (tx) => {
      // Cycle, then source: the catalogue import takes these row locks in the same order.
      await tx.query(
        'SELECT 1 FROM funding_cycles WHERE group_slug=$1 AND slug=$2 FOR UPDATE',
        key,
      );
      const [locked] = await tx.query<{ ok: number }[]>(
        `SELECT 1 AS ok FROM budget_upstream_source
        WHERE group_slug=$1 AND cycle_slug=$2 AND frozen_at IS NULL FOR UPDATE`,
        key,
      );
      if (!locked) return false;
      const current = await this.eligible(tx, key);
      if (
        !current ||
        current.live !== candidate.live ||
        current.revision !== candidate.revision
      )
        return false;
      const proposals = await tx.query<unknown[]>(
        `SELECT module_proposal_id, ballot_proposal_id, payload, content_hash, withdrawn
          FROM budget_upstream_proposal WHERE group_slug=$1 AND cycle_slug=$2
          ORDER BY COALESCE(module_proposal_id,ballot_proposal_id) COLLATE "C"`,
        key,
      );
      const results = await tx.query<unknown[]>(
        `SELECT ballot_proposal_id, options, participation, certified_snapshot_id, certified_version,
          to_char(certified_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS certified_at
          FROM budget_upstream_result WHERE group_slug=$1 AND cycle_slug=$2 ORDER BY ballot_proposal_id COLLATE "C"`,
        key,
      );
      const votes = await tx.query<unknown[]>(
        `SELECT drep_id, proposal_id, vote, trim_scale(voting_power)::text AS voting_power
          FROM budget_upstream_voter_vote WHERE group_slug=$1 AND cycle_slug=$2 ORDER BY drep_id COLLATE "C", proposal_id COLLATE "C"`,
        key,
      );
      const fingerprint = createHash('sha256')
        .update(
          canonicalJson(
            normalizePowers({
              group: key[0],
              cycle: key[1],
              ballot: current.ballot,
              proposals,
              results,
              votes,
            }),
          ),
        )
        .digest('hex');
      await tx.query(
        `UPDATE funding_cycles SET record=jsonb_set(record,'{state}','"closed"')
        WHERE group_slug=$1 AND slug=$2 AND record->>'state'<>'closed'`,
        key,
      );
      if (current.live && capture) {
        await tx.query(
          `SELECT record_budget_cycle_close($1,$2,$3,'gateway drep-distribution',$4::jsonb)`,
          [...key, capture.epoch, JSON.stringify(capture.powers)],
        );
      }
      await tx.query(
        `UPDATE budget_upstream_source SET frozen_at=clock_timestamp(), certification=$3::jsonb
        WHERE group_slug=$1 AND cycle_slug=$2`,
        [
          ...key,
          JSON.stringify({
            ...current.certified,
            fingerprint,
            powers: !current.live
              ? 'historical'
              : capture
                ? 'captured'
                : 'powers_missing',
          }),
        ],
      );
      return true;
    });
  }

  private async eligible(db: DataSource | EntityManager, key: string[]) {
    const [source]: Source[] = await db.query(
      `SELECT s.ballot_id, s.ballot_voting, s.voter_sync, s.last_error, c.record->>'state' AS state
      FROM budget_upstream_source s JOIN funding_cycles c ON c.group_slug=s.group_slug AND c.slug=s.cycle_slug
      JOIN funding_groups g ON g.slug=s.group_slug WHERE s.group_slug=$1 AND s.cycle_slug=$2 AND s.frozen_at IS NULL
        AND g.record->'mechanism'->>'kind'='drep-poll'`,
      key,
    );
    if (source?.ballot_voting?.status !== 'closed' || source.last_error)
      return null;
    const rows: (CertificationRow & {
      options: unknown;
      final: boolean;
      updated_at: string | null;
    })[] = await db.query(
      `
      SELECT p.ballot_proposal_id AS id,
        CASE WHEN p.payload->'ballot' IS NOT NULL THEN jsonb_build_object(
          'voteType',p.payload->'ballot'->'voteType','voteOptions',p.payload->'ballot'->'voteOptions') END AS options,
        CASE WHEN r.state='certified' AND l.linked THEN to_char(r.certified_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END AS at,
        r.certified_snapshot_id AS snapshot, r.certified_version AS version,
        -- A final marker alone does not guarantee a complete tally. The reader prefers
        -- the DRep group when present, so require every declared option there too.
        COALESCE(r.state='live' AND r.options->>'source'='final' AND l.linked
          AND r.options->'results' @> l.required
          AND (r.options->>'resultsByGroup' IS NULL OR r.options#>'{resultsByGroup,drep,results}' @> l.required),
          false) AS final,
        p.payload->'ballot'->'result'->>'updatedAt' AS updated_at
      FROM budget_upstream_proposal p LEFT JOIN budget_upstream_result r USING (group_slug,cycle_slug,ballot_proposal_id)
      CROSS JOIN LATERAL (SELECT COALESCE(p.payload->'ballot'->>'ballotId'=$3
          AND p.payload->'ballot'->'result'->>'ballotId'=$3
          AND p.payload->'ballot'->'result'->>'proposalId'=p.ballot_proposal_id, false) AS linked,
          (SELECT jsonb_agg(jsonb_build_object('id',opt->'id','label',opt->'label'))
           FROM jsonb_array_elements(p.payload->'ballot'->'voteOptions') opt) AS required) l
      WHERE p.group_slug=$1 AND p.cycle_slug=$2 AND p.ballot_proposal_id IS NOT NULL
      ORDER BY p.ballot_proposal_id COLLATE "C"`,
      [...key, source.ballot_id],
    );
    const { proposalCount, ...voting } = source.ballot_voting;
    const voterScope = createHash('sha256')
      .update(
        JSON.stringify([
          source.ballot_id,
          source.ballot_voting,
          rows.map(({ id, options }) => [id, options]),
        ]),
      )
      .digest('hex');
    const ballot = { id: source.ballot_id, ...voting, proposalCount };
    const pass =
      source.voter_sync?.scope === voterScope
        ? source.voter_sync.final
        : undefined;
    const certified =
      certification(ballot, pass, rows) ??
      legacyFinal(
        ballot,
        pass,
        rows.map(({ id, final, updated_at }) => ({
          id,
          final,
          updatedAt: updated_at,
        })),
      );
    if (
      !certified ||
      (certified.basis === 'legacy-final' && source.state !== 'closed')
    )
      return null;
    return {
      certified,
      ballot: source.ballot_id,
      live: ['open', 'ongoing'].includes(source.state),
      revision: JSON.stringify([voterScope, source.voter_sync.final, rows]),
    };
  }

  async checkFrozen() {
    const cycles: (CycleKey & {
      ballot_id: string;
      version: number;
      cache: UpstreamCache;
    })[] = await this.db.query(`
      SELECT group_slug,cycle_slug,ballot_id,COALESCE((certification->>'version')::integer,0) AS version, etags->'ballotProposals' AS cache
      FROM budget_upstream_source WHERE frozen_at IS NOT NULL AND certification IS NOT NULL
      ORDER BY group_slug,cycle_slug`);
    for (const cycle of cycles) {
      try {
        const { data } = await this.ekklesia.listBallotProposals(
          cycle.ballot_id,
          cycle.cache,
        );
        const version = data.reduce(
          (max, row) =>
            row.result?.certifiedAt
              ? Math.max(max, row.result.certifiedVersion ?? 0)
              : max,
          cycle.version,
        );
        if (version <= cycle.version) continue;
        await this.db.query(
          `INSERT INTO budget_upstream_recertification
          (group_slug,cycle_slug,observed_day,observed_version) VALUES ($1,$2,(now() AT TIME ZONE 'UTC')::date,$3)
          ON CONFLICT DO NOTHING`,
          [cycle.group_slug, cycle.cycle_slug, version],
        );
      } catch (error) {
        this.logger.warn(
          `Could not check frozen Ekklesia cycle ${cycle.group_slug}/${cycle.cycle_slug} (${error instanceof Error ? error.name : 'unknown error'})`,
        );
        // A deferred provider defers every remaining read; the next run checks again.
        if (error instanceof ProviderDeferred) return;
      }
    }
  }
}
