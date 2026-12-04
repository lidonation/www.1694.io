import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { z } from 'zod';
import { EntityFundsService } from './entity-funds.service';
import { publicEntityLogoSchema } from './entity-registry.schema';
import { actionFreshness } from '../governance-actions/governance-action-freshness';
import { GovernanceService } from '../governance/governance.service';
import {
  ENTITY_ACTIONS_SQL,
  ENTITY_PROPOSALS_SQL,
  ENTITY_RECORD_SQL,
} from './entity-profile.sql';
import {
  publicEntityChanges,
  type EntityAction,
  type EntityPage,
  type EntityPageQuery,
  type EntityProfile,
  type EntityProposal,
  type EntityRedirect,
  type PublicEntityRecord,
  type SourcedDetail,
} from './entity-profile.contract';

type Identity = {
  id: string;
  slug: string;
  kind: EntityProfile['identity']['kind']['value'];
  status: EntityProfile['identity']['status']['value'];
  kind_source: 'public_record' | 'entity';
  kind_recorded_on: Date;
  status_recorded_on: Date;
};
type Detail = {
  field: string;
  value: unknown;
  source: 'public_record' | 'entity';
  recorded_on: string;
};
const proposalMatch = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  group: z.object({ slug: z.string(), name: z.string() }),
  cycle: z.object({ slug: z.string(), label: z.string() }),
  steps: z
    .array(
      z.object({ key: z.string(), label: z.string(), position: z.number() }),
    )
    .min(1),
  reachedSteps: z.array(z.string()).min(1),
  readAt: z.iso.date(),
});
const page = <T>(
  data: T[],
  total: number,
  q: EntityPageQuery,
): EntityPage<T> => ({
  data,
  totalItems: total,
  currentPage: q.page,
  itemsPerPage: q.pageSize,
  totalPages: Math.ceil(total / q.pageSize),
});
const preview = { page: 1, pageSize: 3 };
// Editorial snapshots have no ledger epoch; use a conservative month as their maximum age.
const EDITORIAL_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

@Injectable()
export class EntityProfileService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly governance: GovernanceService,
    private readonly funds: EntityFundsService,
  ) {}

  private network() {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (network === 'mainnet' || network === 'preview' || network === 'preprod')
      return network;
    throw new ServiceUnavailableException(
      'The entity chain network cannot be established.',
    );
  }

  private async resolve(m: EntityManager, slug: string): Promise<Identity> {
    const rows = await m.query<Identity[]>(
      `SELECT e.id,e.slug,e.kind,e.status,e.kind_source,e.kind_recorded_on,e.status_recorded_on
      FROM entity_slugs s JOIN entities e ON e.id=s.entity_id WHERE s.slug=$1`,
      [slug],
    );
    if (!rows.length) throw new NotFoundException('Unknown entity');
    return rows[0];
  }

  private async actionPage(
    m: EntityManager,
    id: string,
    q: EntityPageQuery,
    chainEpoch: number | null,
  ) {
    const [row] = await m.query<Array<{ total: string; data: EntityAction[] }>>(
      ENTITY_ACTIONS_SQL,
      [id, this.network(), q.pageSize, (q.page - 1) * q.pageSize, chainEpoch],
    );
    return page(row.data, Number(row.total), q);
  }

  private async proposalPage(m: EntityManager, id: string, q: EntityPageQuery) {
    const [result] = await m.query<
      Array<{ total: string; data: Array<{ matches: unknown[] }> }>
    >(ENTITY_PROPOSALS_SQL, [
      id,
      this.network(),
      q.pageSize,
      (q.page - 1) * q.pageSize,
    ]);
    const data = result.data.map((row) => {
      if (row.matches.length !== 1)
        throw new ServiceUnavailableException(
          'An entity proposal tie is missing or ambiguous.',
        );
      const parsed = proposalMatch.safeParse(row.matches[0]);
      if (!parsed.success)
        throw new ServiceUnavailableException(
          'An entity proposal snapshot is invalid.',
        );
      const p = parsed.data;
      if (p.reachedSteps.some((key) => !p.steps.some((s) => s.key === key)))
        throw new ServiceUnavailableException(
          'An entity proposal step is unknown.',
        );
      const status = p.steps
        .filter((s) => p.reachedSteps.includes(s.key))
        .sort((a, b) => b.position - a.position)[0];
      return {
        id: p.id,
        title: p.title,
        group: p.group,
        cycle: p.cycle,
        status: { key: status.key, label: status.label },
      };
    });
    return page<EntityProposal>(data, Number(result.total), q);
  }

  private async groups(m: EntityManager, id: string) {
    return m.query<Array<{ slug: string; name: string }>>(
      `SELECT g.slug,g.record->>'name' AS name FROM entity_groups eg JOIN funding_groups g ON g.slug=eg.group_slug WHERE eg.entity_id=$1 ORDER BY g.position,g.slug`,
      [id],
    );
  }

  async read(slug: string): Promise<EntityProfile | EntityRedirect> {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const e = await this.resolve(m, slug);
      if (e.slug !== slug) return { slug: e.slug, redirected: true };
      const details = await m.query<Detail[]>(
        `SELECT field,value,source,recorded_on::text FROM entity_details WHERE entity_id=$1 ORDER BY field`,
        [e.id],
      );
      const get = <T>(field: string): SourcedDetail<T> | null => {
        const d = details.find((d) => d.field === field);
        return d
          ? { value: d.value as T, source: d.source, recordedOn: d.recorded_on }
          : null;
      };
      const name = get<string>('name');
      if (!name || typeof name.value !== 'string')
        throw new ServiceUnavailableException(
          'The public entity name is unavailable.',
        );
      const groups = await this.groups(m, e.id);
      const dreps = await m.query<Array<{ id: string; network: string }>>(
        `SELECT drep_id AS id,network FROM entity_dreps WHERE entity_id=$1 AND network=$2 ORDER BY drep_id`,
        [e.id, this.network()],
      );
      const chainEpoch = await this.governance.getChainEpoch();
      const governanceActions = await this.actionPage(
        m,
        e.id,
        preview,
        chainEpoch,
      );
      const proposals = groups.length
        ? null
        : await this.proposalPage(m, e.id, preview);
      const [{ read_at }] = await m.query<Array<{ read_at: Date }>>(
        'SELECT transaction_timestamp() AS read_at',
      );
      const funds = groups.length
        ? null
        : (
            await this.funds.read([e.id], this.network(), { db: m, chainEpoch })
          ).get(e.id);
      if (!groups.length && funds?.kind !== 'figures')
        throw new ServiceUnavailableException(
          'The entity funds view changed. Try again.',
        );
      const dates = [
        e.kind_recorded_on.toISOString(),
        e.status_recorded_on.toISOString(),
        ...details.map((d) => d.recorded_on),
      ];
      if (funds?.kind === 'figures') {
        for (const figure of [
          funds.awarded,
          funds.distributed,
          funds.returned,
        ]) {
          if ('source' in figure)
            dates.push(
              figure.source.kind === 'entity'
                ? figure.source.recordedOn
                : figure.source.readAt,
            );
          if (figure.kind === 'milestones')
            dates.push(...figure.contracts.map((c) => c.source.readAt));
        }
      }
      const [{ oldest }] = await m.query<Array<{ oldest: string | null }>>(
        `SELECT min(recorded_on)::text AS oldest FROM entity_governance_actions WHERE entity_id=$1 AND network=$2`,
        [e.id, this.network()],
      );
      if (oldest) dates.push(oldest);
      if (proposals) {
        const [{ oldest: proposalReadAt }] = await m.query<
          Array<{ oldest: string | null }>
        >(
          `SELECT min(c.record->'proposalList'->>'readAt') AS oldest FROM entity_proposals ep JOIN funding_cycles c ON c.group_slug=ep.proposal_source WHERE ep.entity_id=$1 AND ep.network=$2 AND EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) r WHERE r->>'id'=ep.proposal_id OR COALESCE(r->'detail'->'legacyIds','[]'::jsonb) ? ep.proposal_id)`,
          [e.id, this.network()],
        );
        if (proposalReadAt) dates.push(proposalReadAt);
      }
      const [{ finished_at, epoch }] = await m.query<
        Array<{ finished_at: Date | null; epoch: number | null }>
      >(
        `SELECT (SELECT finished_at FROM cardano_sync_completion WHERE scope='proposals-sync:all') AS finished_at, (SELECT epoch FROM cardano_sync_completion WHERE scope='proposals-sync:all') AS epoch`,
      );
      if (governanceActions.totalItems > 0 && finished_at)
        dates.push(finished_at.toISOString());
      const stale =
        dates.some(
          (date) =>
            read_at.getTime() - new Date(date).getTime() > EDITORIAL_MAX_AGE_MS,
        ) ||
        (governanceActions.totalItems > 0 &&
          actionFreshness({ updated_at: finished_at, epoch }, chainEpoch)
            .stale !== false);
      const rawLogo = get<unknown>('logo');
      const parsedLogo = rawLogo
        ? publicEntityLogoSchema.safeParse(rawLogo.value)
        : null;
      if (parsedLogo && !parsedLogo.success)
        throw new ServiceUnavailableException('The published logo is invalid.');
      return {
        id: e.id,
        slug: e.slug,
        identity: {
          name,
          kind: {
            value: e.kind,
            source: e.kind_source,
            recordedOn: e.kind_recorded_on.toISOString(),
          },
          status: {
            value: e.status,
            source: 'public_record',
            recordedOn: e.status_recorded_on.toISOString(),
          },
          description: get<string>('description'),
          logo:
            rawLogo && parsedLogo?.success
              ? { ...rawLogo, value: parsedLogo.data }
              : null,
          links: details
            .filter((d) =>
              ['website', 'x', 'github', 'cardano_forum'].includes(d.field),
            )
            .map((d) => ({
              kind: d.field,
              value: d.value as string,
              source: d.source,
              recordedOn: d.recorded_on,
            })),
        },
        governanceActions,
        ...(proposals ? { proposals } : {}),
        ...(funds?.kind === 'figures' ? { funds } : {}),
        linkedWallets: [],
        alsoOn1694: { groups, dreps },
        readAt: new Date(
          Math.min(...dates.map((d) => new Date(d).getTime())),
        ).toISOString(),
        stale,
      };
    });
  }

  async actions(slug: string, q: EntityPageQuery) {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const e = await this.resolve(m, slug);
      return e.slug !== slug
        ? { slug: e.slug, redirected: true }
        : this.actionPage(m, e.id, q, await this.governance.getChainEpoch());
    });
  }

  async proposals(slug: string, q: EntityPageQuery) {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const e = await this.resolve(m, slug);
      if (e.slug !== slug) return { slug: e.slug, redirected: true };
      if ((await this.groups(m, e.id)).length)
        throw new NotFoundException('Proposals are on the group page');
      return this.proposalPage(m, e.id, q);
    });
  }

  async record(slug: string, q: EntityPageQuery) {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const e = await this.resolve(m, slug);
      if (e.slug !== slug) return { slug: e.slug, redirected: true };
      const [row] = await m.query<
        Array<{ total: string; data: PublicEntityRecord[] }>
      >(ENTITY_RECORD_SQL, [
        e.id,
        [...publicEntityChanges],
        q.pageSize,
        (q.page - 1) * q.pageSize,
      ]);
      return page(row.data, Number(row.total), q);
    });
  }
}
