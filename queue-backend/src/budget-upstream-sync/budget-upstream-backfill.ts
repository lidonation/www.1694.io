import { setTimeout } from 'node:timers/promises';
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ProviderDeferred } from '../blockfrost/request-budget';
import {
  BudgetUpstreamVotersStore,
  type VoterPassProgress,
} from '../budget-upstream-voters/budget-upstream-voters.store';
import type { CycleKey } from './budget-upstream-sync.read';
import { BudgetUpstreamSyncStore } from './budget-upstream-sync.store';
import { CertifiedFreezeStore } from './certified-freeze.store';

export type BackfillReport = {
  cycle: string;
  frozen: boolean;
  /** True when this run sealed it; false for an existing freeze or an unfrozen cycle. */
  sealedNow: boolean;
  basis: 'certified' | 'legacy-final' | null;
  fingerprint: string | null;
  proposals: number;
  ballotProposals: number;
  results: number;
  voters: number;
  votes: number;
  lastError: string | null;
};

/**
 * One hand-run read, final voter pass and freeze for cycles that closed before their
 * upstream source was declared. Only `closed` cycles qualify: the freeze captures DRep
 * powers solely for a live close, so a late read is never recorded as the close-time
 * snapshot (docs/implementation/373-budget-snapshots.md).
 */
@Injectable()
export class BudgetUpstreamBackfill {
  private readonly logger = new Logger(BudgetUpstreamBackfill.name);
  // Replaceable in tests; production waits for the provider's retry time.
  protected wait = (ms: number): Promise<unknown> => setTimeout(ms);

  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly sync: BudgetUpstreamSyncStore,
    private readonly voters: BudgetUpstreamVotersStore,
    private readonly freeze: CertifiedFreezeStore,
  ) {}

  async run(cycles: CycleKey[]): Promise<BackfillReport[]> {
    const pending: CycleKey[] = [];
    for (const cycle of cycles)
      if (!(await this.eligible(cycle))) pending.push(cycle);
    const before = new Set(
      (await this.reports(cycles)).filter((r) => r.frozen).map((r) => r.cycle),
    );
    for (const cycle of pending) {
      const status = await this.deferred(() => this.sync.syncCycle(cycle));
      if (status !== 'synced')
        throw new Error(
          `${label(cycle)} is being synced by another worker; run the backfill again`,
        );
    }
    if (pending.length) {
      let progress: VoterPassProgress | undefined;
      await this.deferred(() =>
        this.voters.run(
          progress,
          (value) => {
            progress = value;
            return Promise.resolve();
          },
          pending,
        ),
      );
      // The voter pass freezes each cycle it finalises; this covers a pass that was already final.
      for (const cycle of pending) await this.freeze.freeze(cycle);
    }
    return (await this.reports(cycles)).map((report) => ({
      ...report,
      sealedNow: report.frozen && !before.has(report.cycle),
    }));
  }

  /** Validates every cycle before any write; returns true when it is already frozen. */
  private async eligible(cycle: CycleKey) {
    const [row] = await this.db.query<
      { state: string; kind: string | null; frozen: boolean }[]
    >(
      `SELECT c.record->>'state' AS state, g.record->'mechanism'->>'kind' AS kind,
        s.frozen_at IS NOT NULL AS frozen
      FROM budget_upstream_source s
      JOIN funding_cycles c ON c.group_slug=s.group_slug AND c.slug=s.cycle_slug
      JOIN funding_groups g ON g.slug=s.group_slug
      WHERE s.group_slug=$1 AND s.cycle_slug=$2`,
      [cycle.group_slug, cycle.cycle_slug],
    );
    if (!row)
      throw new Error(
        `${label(cycle)} has no upstream source; import the catalogue first`,
      );
    if (row.kind !== 'drep-poll')
      throw new Error(`${label(cycle)} is not a DRep-poll cycle`);
    if (row.state !== 'closed')
      throw new Error(
        `${label(cycle)} is ${row.state}; the backfill only reads cycles that are already closed`,
      );
    return row.frozen;
  }

  private async deferred<T>(read: () => Promise<T>): Promise<T> {
    for (;;) {
      try {
        return await read();
      } catch (error) {
        if (!(error instanceof ProviderDeferred)) throw error;
        const delay = Math.max(1000, error.retryAt - Date.now());
        this.logger.log(
          `Upstream asked to wait; resuming in ${Math.ceil(delay / 1000)}s`,
        );
        await this.wait(delay);
      }
    }
  }

  private async reports(cycles: CycleKey[]) {
    const reports: BackfillReport[] = [];
    for (const cycle of cycles) {
      const key = [cycle.group_slug, cycle.cycle_slug];
      const [row] = await this.db.query<
        (Omit<BackfillReport, 'cycle' | 'frozen' | 'sealedNow'> & {
          frozen_at: Date | null;
          last_error: string | null;
        })[]
      >(
        `SELECT s.frozen_at, s.last_error,
          CASE WHEN s.frozen_at IS NULL THEN NULL ELSE COALESCE(s.certification->>'basis','certified') END AS basis,
          s.certification->>'fingerprint' AS fingerprint,
          (SELECT count(*)::int FROM budget_upstream_proposal p WHERE (p.group_slug,p.cycle_slug)=(s.group_slug,s.cycle_slug)) AS proposals,
          (SELECT count(*)::int FROM budget_upstream_proposal p WHERE (p.group_slug,p.cycle_slug)=(s.group_slug,s.cycle_slug)
            AND p.ballot_proposal_id IS NOT NULL) AS "ballotProposals",
          (SELECT count(*)::int FROM budget_upstream_result r WHERE (r.group_slug,r.cycle_slug)=(s.group_slug,s.cycle_slug)) AS results,
          (SELECT count(DISTINCT v.drep_id)::int FROM budget_upstream_voter_vote v WHERE (v.group_slug,v.cycle_slug)=(s.group_slug,s.cycle_slug)) AS voters,
          (SELECT count(*)::int FROM budget_upstream_voter_vote v WHERE (v.group_slug,v.cycle_slug)=(s.group_slug,s.cycle_slug)) AS votes
        FROM budget_upstream_source s WHERE s.group_slug=$1 AND s.cycle_slug=$2`,
        key,
      );
      const { frozen_at, last_error, ...counts } = row;
      reports.push({
        cycle: label(cycle),
        frozen: frozen_at !== null,
        sealedNow: false,
        ...counts,
        lastError: last_error,
      });
    }
    return reports;
  }
}

const label = (cycle: CycleKey) => `${cycle.group_slug}/${cycle.cycle_slug}`;
