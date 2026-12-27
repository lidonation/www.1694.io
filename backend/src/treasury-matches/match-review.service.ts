import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, type EntityManager } from 'typeorm';
import { within } from '../common/deadline';
import type { Reviewer } from '../entity-review/entity-review.contract';
import { anchorText } from '../governance-actions/action-text';
import { governanceActionTypes } from '../governance-actions/governance-actions.schemas';
import { canonicalActionId, resolveActionId } from '../governance/action-id';
import {
  actionRef,
  GatewayActions,
  mapBounded,
  type GatewayAction,
} from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import type {
  DecideMatch,
  MatchChange,
  MatchReviewDetail,
  MatchReviewPage,
  MatchReviewPageQuery,
  MatchReviewState,
  MatchReviewSummary,
  MatchRow,
  RecordedMatch,
} from './match-review.contract';

/** The other queues never wait longer than this for the gateway to count this one. */
const COUNT_DEADLINE_MS = 3_000;

type Queries = Pick<EntityManager, 'query'>;
type StoredMatch = MatchRow & { ref: string; vendorEntityId: string | null };
type NewMatch = Pick<MatchRow, 'instanceId' | 'projectId'>;

const TREASURY = governanceActionTypes['treasury-withdrawal'];
const isEnacted = (a: GatewayAction) =>
  a.governance_type === TREASURY && a.enacted_epoch !== null;
const byAge = (a: GatewayAction, b: GatewayAction) =>
  a.enacted_epoch - b.enacted_epoch ||
  (a.submitted_at ?? '').localeCompare(b.submitted_at ?? '') ||
  actionRef(a).localeCompare(actionRef(b));

const sameTarget = (a: NewMatch, b: NewMatch) =>
  a.instanceId === b.instanceId && a.projectId === b.projectId;
const reviewed = (rows: StoredMatch[]) => rows.filter((r) => r.reviewer);
/** Leaves the vendor's name out: renaming an entity is not a change to the match. */
const revisionOf = (rows: StoredMatch[]) =>
  createHash('sha256')
    .update(
      JSON.stringify(rows, (key, value: unknown) =>
        key === 'vendorName' ? undefined : value,
      ),
    )
    .digest('hex');
const published = ({
  tracking,
  instanceId,
  projectId,
  vendorName,
  evidence,
  reviewer,
  reviewedOn,
}: StoredMatch): MatchRow => ({
  tracking,
  instanceId,
  projectId,
  vendorName,
  evidence,
  reviewer,
  reviewedOn,
});
const recorded = (row: StoredMatch): RecordedMatch => ({
  ...published(row),
  vendorEntityId: row.vendorEntityId,
});

function refOf(actionId: string) {
  try {
    return resolveActionId(actionId);
  } catch (error) {
    if (error instanceof BadRequestException) throw new NotFoundException();
    throw error;
  }
}

/** The rows a decision writes; none when it removes the match. */
function rowsOf(input: DecideMatch): NewMatch[] {
  switch (input.tracking) {
    case 'project':
      return input.projects;
    case 'contract':
      return input.instanceIds.map((instanceId) => ({
        instanceId,
        projectId: null,
      }));
    case 'wallet':
      return [{ instanceId: null, projectId: null }];
    case 'none':
      return [];
  }
}

/** What the table refuses, in words a reviewer can act on. */
function refusal(error: unknown) {
  if (!(error instanceof QueryFailedError)) return null;
  const { constraint } = error.driverError as { constraint?: string };
  if (constraint === 'treasury_match_not_a_test')
    return 'EX-000-01, EX-000-02 and 12345 are test projects on the Mainnet contracts. No withdrawal paid them.';
  if (constraint === 'treasury_match_once')
    return 'The same project or contract is in the list twice. Remove one of them.';
  return null;
}

/** Reviewed matches between enacted withdrawals and what they paid (#878). Mainnet only, like the tracking it feeds. */
@Injectable()
export class MatchReviewService {
  private readonly logger = new Logger(MatchReviewService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly gateway: GatewayActions,
  ) {}

  /** Withdrawals nobody has matched. Null when the gateway did not answer in time. */
  async waiting(reviewer: Reviewer): Promise<number | null> {
    try {
      const { waiting } = await within(COUNT_DEADLINE_MS, this.queue(reviewer));
      return waiting.length;
    } catch (error) {
      this.logger.warn(
        `Treasury matches not counted (${gatewayFailureReason(error)})`,
      );
      return null;
    }
  }

  async list(
    reviewer: Reviewer,
    { page, pageSize }: MatchReviewPageQuery,
  ): Promise<MatchReviewPage> {
    const { waiting, matched } = await this.queue(reviewer);
    const actions = [...waiting, ...matched];
    const shown = actions.slice((page - 1) * pageSize, page * pageSize);
    return {
      data: await this.summaries(reviewer, shown),
      page,
      pageSize,
      totalItems: actions.length,
      totalPages: Math.ceil(actions.length / pageSize),
    };
  }

  async detail(
    reviewer: Reviewer,
    actionId: string,
  ): Promise<MatchReviewDetail> {
    const action = await this.enacted(reviewer, refOf(actionId));
    const ref = actionRef(action);
    const [[summary], state, withdrawals, known] = await Promise.all([
      this.summaries(reviewer, [action]),
      this.state(this.db, reviewer, ref),
      this.gateway.withdrawals(action),
      this.known(reviewer),
    ]);
    return { ...summary, ...state, withdrawals, known };
  }

  /** Answers from its own transaction: once a decision is saved, a gateway failure cannot make it look lost. */
  async decide(
    reviewer: Reviewer,
    actionId: string,
    input: DecideMatch,
  ): Promise<MatchReviewState> {
    const { network, stakeKey } = reviewer;
    const ref = refOf(actionId);
    await this.enacted(reviewer, ref);
    const wanted = rowsOf(input);
    try {
      return await this.db.transaction(async (m) => {
        // The lock of the table's own trigger, taken before reading what this decision replaces.
        await m.query('SELECT pg_advisory_xact_lock(866,hashtext($1))', [
          network + ref,
        ]);
        const rows = await this.rows(m, reviewer, [ref]);
        const before = reviewed(rows);
        if (revisionOf(before) !== input.revision)
          throw new ConflictException(
            'Someone else changed this match after you opened it.',
          );
        if (!wanted.length && !before.length)
          throw new UnprocessableEntityException(
            'This withdrawal has no match to remove.',
          );
        await m.query(
          `DELETE FROM treasury_action_matches t WHERE t.network=$1 AND t.action_ref=$2
            AND (t.reviewer IS NOT NULL OR EXISTS (
              SELECT 1 FROM jsonb_to_recordset($3::jsonb) AS w("instanceId" text,"projectId" text)
              WHERE w."instanceId" IS NOT DISTINCT FROM t.instance_id AND w."projectId" IS NOT DISTINCT FROM t.project_id))`,
          [network, ref, JSON.stringify(wanted)],
        );
        // This screen does not name vendors, so a row that stays keeps the one it had.
        const vendorOf = (row: NewMatch) =>
          [...before, ...rows].find((r) => sameTarget(r, row))?.vendorEntityId;
        await m.query(
          `INSERT INTO treasury_action_matches
            (network,action_ref,tracking,instance_id,project_id,vendor_entity_id,evidence,reviewer,reviewed_on)
          SELECT $1,$2,$3,w."instanceId",w."projectId",w."vendorEntityId",$4,$5,(clock_timestamp() AT TIME ZONE 'UTC')::date
          FROM jsonb_to_recordset($6::jsonb) AS w("instanceId" text,"projectId" text,"vendorEntityId" text)`,
          [
            network,
            ref,
            input.tracking,
            input.evidence,
            stakeKey,
            JSON.stringify(
              wanted.map((row) => ({ ...row, vendorEntityId: vendorOf(row) })),
            ),
          ],
        );
        const after = reviewed(await this.rows(m, reviewer, [ref]));
        await m.query(
          `INSERT INTO treasury_action_match_changes
            (network,action_ref,matches_before,matches_after,evidence,reviewer)
          VALUES($1,$2,$3::jsonb,$4::jsonb,$5,$6)`,
          [
            network,
            ref,
            JSON.stringify(before.map(recorded)),
            JSON.stringify(after.map(recorded)),
            input.evidence,
            stakeKey,
          ],
        );
        return this.state(m, reviewer, ref);
      });
    } catch (error) {
      const message = refusal(error);
      if (message) throw new UnprocessableEntityException(message);
      throw error;
    }
  }

  /** Every enacted withdrawal, oldest first, split by whether a person has matched it. */
  private async queue(reviewer: Reviewer) {
    if (reviewer.network !== 'mainnet') return { waiting: [], matched: [] };
    const [{ actions }, rows] = await Promise.all([
      this.gateway.listActions({ type: TREASURY }),
      this.db.query<{ ref: string }[]>(
        `SELECT DISTINCT action_ref AS ref FROM treasury_action_matches
        WHERE network=$1 AND reviewer IS NOT NULL`,
        [reviewer.network],
      ),
    ]);
    const done = new Set(rows.map(({ ref }) => ref));
    const enacted = actions.filter(isEnacted).sort(byAge);
    return {
      waiting: enacted.filter((a) => !done.has(actionRef(a))),
      matched: enacted.filter((a) => done.has(actionRef(a))),
    };
  }

  private async enacted(reviewer: Reviewer, ref: string) {
    const action =
      reviewer.network === 'mainnet'
        ? (await this.gateway.byIds([ref])).get(ref)
        : undefined;
    if (!action || !isEnacted(action))
      throw new NotFoundException('No enacted treasury withdrawal has this ID');
    return action;
  }

  private async summaries(
    reviewer: Reviewer,
    actions: GatewayAction[],
  ): Promise<MatchReviewSummary[]> {
    const [rows, dates, facts] = await Promise.all([
      this.rows(this.db, reviewer, actions.map(actionRef)),
      this.gateway.epochBounds([
        ...new Set(actions.map((a) => a.enacted_epoch)),
      ]),
      mapBounded(actions, async (action) => {
        const [anchor, withdrawals] = await Promise.all([
          this.gateway.anchor(action),
          this.gateway.withdrawals(action),
        ]);
        return {
          title: anchorText(anchor, 'title'),
          amountLovelace: withdrawals
            .reduce((sum, w) => sum + BigInt(w.amountLovelace), 0n)
            .toString(),
        };
      }),
    ]);
    return actions.map((action, i) => {
      const ref = actionRef(action);
      return {
        ref,
        id: canonicalActionId(ref),
        ...facts[i],
        enactedEpoch: action.enacted_epoch,
        enactedAt: dates.get(action.enacted_epoch)?.start ?? null,
        ...this.split(rows.filter((row) => row.ref === ref)),
      };
    });
  }

  private split(rows: StoredMatch[]) {
    return {
      matches: reviewed(rows).map(published),
      suggestions: rows.filter((r) => !r.reviewer).map(published),
    };
  }

  private rows(db: Queries, { network }: Reviewer, refs: string[]) {
    return db.query<StoredMatch[]>(
      `SELECT m.action_ref AS ref,m.tracking,m.instance_id AS "instanceId",m.project_id AS "projectId",
        m.vendor_entity_id AS "vendorEntityId",CASE WHEN e.id IS NOT NULL THEN COALESCE(n.value#>>'{}',e.slug) END AS "vendorName",
        m.evidence,m.reviewer,m.reviewed_on::text AS "reviewedOn"
      FROM treasury_action_matches m
      LEFT JOIN entities e ON e.id=entity_current(m.vendor_entity_id)
      LEFT JOIN entity_details n ON n.entity_id=e.id AND n.field='name'
      WHERE m.network=$1 AND m.action_ref=ANY($2::text[])
      ORDER BY m.project_id,m.instance_id`,
      [network, refs],
    );
  }

  private async state(
    db: Queries,
    reviewer: Reviewer,
    ref: string,
  ): Promise<MatchReviewState> {
    // Rows and revision come from one read, so what is shown is what a save is checked against.
    const rows = await this.rows(db, reviewer, [ref]);
    return {
      ...this.split(rows),
      revision: revisionOf(reviewed(rows)),
      history: await this.history(db, reviewer, ref),
    };
  }

  private async history(db: Queries, { network }: Reviewer, ref: string) {
    const rows = await db.query<
      Array<Omit<MatchChange, 'changedAt'> & { changedAt: Date }>
    >(
      `SELECT id::text,changed_at AS "changedAt",reviewer,evidence,matches_before AS before,matches_after AS after
      FROM treasury_action_match_changes WHERE network=$1 AND action_ref=$2 ORDER BY id DESC`,
      [network, ref],
    );
    return rows.map((row) => ({
      ...row,
      changedAt: row.changedAt.toISOString(),
    }));
  }

  private async known({
    network,
  }: Reviewer): Promise<MatchReviewDetail['known']> {
    const rows = await this.db.query<
      { ref: string; instanceId: string; projectId: string | null }[]
    >(
      `SELECT action_ref AS ref,instance_id AS "instanceId",project_id AS "projectId" FROM treasury_action_matches
      WHERE network=$1 AND reviewer IS NOT NULL AND instance_id IS NOT NULL ORDER BY project_id,instance_id,id`,
      [network],
    );
    const projects = new Map(
      rows
        .filter((row) => row.projectId !== null)
        .map(({ instanceId, projectId }) => [
          `${instanceId}/${projectId}`,
          { instanceId, projectId },
        ]),
    );
    const actions = await this.gateway.byIds(rows.map(({ ref }) => ref));
    const first = new Map<string, GatewayAction | null>();
    for (const { ref, instanceId } of rows) {
      const action = actions.get(ref) ?? null;
      const known = first.get(instanceId);
      if (!known || (action && byAge(action, known) < 0))
        first.set(instanceId, action);
    }
    const contracts = await mapBounded(
      [...first],
      async ([instanceId, action]) => ({
        instanceId,
        usedBy:
          action && anchorText(await this.gateway.anchor(action), 'title'),
      }),
    );
    return { contracts, projects: [...projects.values()] };
  }
}
