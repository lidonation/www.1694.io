import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { within } from '../common/deadline';
import { groupBy } from '../common/group-by';
import type { Reviewer } from '../entity-review/entity-review.contract';
import { anchorText } from '../governance-actions/action-text';
import { governanceActionTypes } from '../governance-actions/governance-actions.schemas';
import { canonicalActionId } from '../governance/action-id';
import {
  actionRef,
  actionStatus,
  GatewayActions,
  mapBounded,
  type GatewayAction,
} from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import {
  workItemId,
  type DecideKind,
  type KindReviewDetail,
  type KindReviewPage,
  type KindReviewPageQuery,
  type KindReviewRecord,
  type KindReviewState,
  type KindReviewSummary,
  type KindRow,
  type WorkKey,
} from './kinds-of-work.contract';
import { projectRefSql } from './kinds-of-work.reader';
import { OpenProposalsReader } from './open-proposals.reader';

/** The other queues never wait longer than this for this one to be counted. */
const COUNT_DEADLINE_MS = 3_000;
const TREASURY = governanceActionTypes['treasury-withdrawal'];

type Queries = Pick<EntityManager, 'query'>;
type StoredKind = KindRow & WorkKey;
interface Item extends WorkKey {
  id: string;
  title: string | null;
  appearedAt: string | null;
  description: string | null;
  /** References of the actions behind it. */
  refs: string[];
  /** Its title and text are read from the gateway when it is shown. */
  action?: GatewayAction;
}

const shown = ({
  id,
  kind,
  note,
  reviewer,
  reviewedOn,
}: StoredKind): KindRow => ({
  id,
  kind,
  note,
  reviewer,
  reviewedOn,
});

/** `rows` are of one item, newest first. */
function stateOf(rows: StoredKind[]): KindReviewState {
  const current = rows.find((row) => row.reviewer);
  if (current) return { current: shown(current), suggestion: null };
  return { current: null, suggestion: rows[0] ? shown(rows[0]) : null };
}

/** Where a person confirms the kind of work of each project and open request (#941). Mainnet only, like the projects. */
@Injectable()
export class KindReviewService {
  private readonly logger = new Logger(KindReviewService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly gateway: GatewayActions,
    private readonly proposals: OpenProposalsReader,
  ) {}

  /** Projects and requests nobody has confirmed. Null when they could not be read in time. */
  async waiting(reviewer: Reviewer): Promise<number | null> {
    try {
      const queue = await within(COUNT_DEADLINE_MS, this.queue(reviewer));
      return queue.filter(({ state }) => !state.current).length;
    } catch (error) {
      this.logger.warn(
        `Kinds of work not counted (${gatewayFailureReason(error)})`,
      );
      return null;
    }
  }

  async list(
    reviewer: Reviewer,
    { page, pageSize }: KindReviewPageQuery,
  ): Promise<KindReviewPage> {
    const queue = await this.queue(reviewer);
    const onPage = queue.slice((page - 1) * pageSize, page * pageSize);
    return {
      data: await mapBounded(onPage, ({ item, state }) =>
        this.summary(item, state),
      ),
      page,
      pageSize,
      totalItems: queue.length,
      totalPages: Math.ceil(queue.length / pageSize),
    };
  }

  async detail(reviewer: Reviewer, key: WorkKey): Promise<KindReviewDetail> {
    const item = await this.find(reviewer, key);
    const record = await this.record(this.db, reviewer, key);
    return {
      ...(await this.summary(item, record)),
      ...record,
      description: item.action
        ? anchorText(await this.gateway.anchor(item.action), 'abstract')
        : item.description,
      actions: item.refs.map(canonicalActionId),
    };
  }

  /** Answers from its own transaction, so a saved decision never looks lost. */
  async decide(
    reviewer: Reviewer,
    key: WorkKey,
    { kind, note, revision }: DecideKind,
  ): Promise<KindReviewRecord> {
    await this.find(reviewer, key);
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(941,hashtext($1))', [
        reviewer.network + workItemId(key),
      ]);
      const before = await this.record(m, reviewer, key);
      if (before.revision !== revision)
        throw new ConflictException(
          'Someone else changed this kind after you opened it.',
        );
      await m.query(
        `INSERT INTO treasury_kinds_of_work(network,subject,instance_id,ref,kind,note,reviewer,reviewed_on)
         VALUES($1,$2,$3,$4,$5,$6,$7,(clock_timestamp() AT TIME ZONE 'UTC')::date)`,
        [
          reviewer.network,
          key.subject,
          key.instanceId,
          key.ref,
          kind,
          note,
          reviewer.stakeKey,
        ],
      );
      return this.record(m, reviewer, key);
    });
  }

  /** Those nobody has confirmed first, then the rest so they can be corrected; each part oldest first. */
  private async queue(reviewer: Reviewer) {
    if (reviewer.network !== 'mainnet') return [];
    const kinds = await this.rows(this.db, reviewer);
    const byItem = groupBy(kinds, (row) => workItemId(row));
    const items = await this.items(reviewer, kinds);
    return items
      .map((item) => ({ item, state: stateOf(byItem.get(item.id) ?? []) }))
      .sort(
        (a, b) =>
          Number(!!a.state.current) - Number(!!b.state.current) ||
          Number(!a.item.appearedAt) - Number(!b.item.appearedAt) ||
          (a.item.appearedAt ?? '').localeCompare(b.item.appearedAt ?? '') ||
          a.item.id.localeCompare(b.item.id),
      );
  }

  private async find(reviewer: Reviewer, key: WorkKey): Promise<Item> {
    const id = workItemId(key);
    const items =
      reviewer.network === 'mainnet'
        ? await this.items(
            reviewer,
            await this.rows(this.db, reviewer, key),
            key.subject,
          )
        : [];
    const item = items.find((found) => found.id === id);
    if (!item)
      throw new NotFoundException('No project or open request has this ID');
    return item;
  }

  /** Every project and open request, and each request that has a kind already. */
  private async items(
    reviewer: Reviewer,
    kinds: StoredKind[],
    only?: WorkKey['subject'],
  ): Promise<Item[]> {
    const read = (
      subject: WorkKey['subject'],
      source: () => Promise<Omit<Item, 'id' | 'subject'>[]>,
    ) => (!only || only === subject ? source() : Promise.resolve([]));
    const [projects, actions, proposals] = await Promise.all([
      read('project', () => this.projects(reviewer)),
      read('action', () => this.actions(kinds)),
      read('proposal', async () =>
        (await this.proposals.read()).map(({ id, title, summary }) => ({
          instanceId: null,
          ref: id,
          title,
          appearedAt: null,
          description: summary,
          refs: [],
        })),
      ),
    ]);
    const named =
      (subject: WorkKey['subject']) =>
      (item: Omit<Item, 'id' | 'subject'>): Item => ({
        ...item,
        subject,
        id: workItemId({ ...item, subject }),
      });
    return [
      ...projects.map(named('project')),
      ...actions.map(named('action')),
      ...proposals.map(named('proposal')),
    ];
  }

  private async projects({ network }: Reviewer) {
    const rows = await this.db.query<
      (Omit<Item, 'id' | 'subject' | 'appearedAt'> & {
        appearedAt: Date | null;
      })[]
    >(
      `SELECT DISTINCT ON (p.instance_id,ref) p.instance_id AS "instanceId",${projectRefSql('p')} AS ref,p.title,
        t.block_time AS "appearedAt",s.description,
        ARRAY(SELECT m.action_ref FROM treasury_action_matches m
          WHERE m.network=p.network AND m.instance_id=p.instance_id AND m.reviewer IS NOT NULL
            AND m.project_id IS NOT DISTINCT FROM p.project_id ORDER BY m.action_ref) AS refs
      FROM treasury_project p
      LEFT JOIN treasury_transaction t ON t.network=p.network AND t.instance_id=p.instance_id
        AND t.tx_hash=split_part(p.funding_output,'#',1)
      LEFT JOIN treasury_sundae_project s ON s.network=p.network AND s.instance_id=p.instance_id
        AND s.project_id=p.project_id
      WHERE p.network=$1 AND NOT p.is_test
      ORDER BY p.instance_id,ref,t.block_time`,
      [network],
    );
    return rows.map((row) => ({
      ...row,
      appearedAt: row.appearedAt?.toISOString() ?? null,
    }));
  }

  private async actions(kinds: StoredKind[]) {
    const known = new Set(
      kinds.filter((k) => k.subject === 'action').map(({ ref }) => ref),
    );
    const { actions, epoch } = await this.gateway.listActions({
      type: TREASURY,
    });
    return actions
      .filter(
        (action) =>
          known.has(actionRef(action)) ||
          ['voting', 'ratified'].includes(actionStatus(action, epoch)),
      )
      .map((action) => ({
        instanceId: null,
        ref: actionRef(action),
        title: null,
        appearedAt: action.submitted_at,
        description: null,
        refs: [actionRef(action)],
        action,
      }));
  }

  private async summary(
    { id, subject, instanceId, ref, title, appearedAt, action }: Item,
    { current, suggestion }: KindReviewState,
  ): Promise<KindReviewSummary> {
    return {
      id,
      subject,
      instanceId,
      ref,
      title: action
        ? anchorText(await this.gateway.anchor(action), 'title')
        : title,
      appearedAt,
      current,
      suggestion,
    };
  }

  /** Newest first. */
  private rows(db: Queries, { network }: Reviewer, key?: WorkKey) {
    return db.query<StoredKind[]>(
      `SELECT id::text,subject,instance_id AS "instanceId",ref,kind,note,reviewer,reviewed_on::text AS "reviewedOn"
      FROM treasury_kinds_of_work WHERE network=$1
        AND ($2::text IS NULL OR (subject=$2 AND ref=$3 AND instance_id IS NOT DISTINCT FROM $4::text))
      ORDER BY id DESC`,
      [
        network,
        key?.subject ?? null,
        key?.ref ?? null,
        key?.instanceId ?? null,
      ],
    );
  }

  private async record(
    db: Queries,
    reviewer: Reviewer,
    key: WorkKey,
  ): Promise<KindReviewRecord> {
    const rows = await this.rows(db, reviewer, key);
    const state = stateOf(rows);
    return {
      ...state,
      revision: state.current?.id ?? null,
      history: rows.filter((row) => row.reviewer).map(shown),
    };
  }
}
