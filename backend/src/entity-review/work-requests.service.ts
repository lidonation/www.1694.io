import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { EntityMessages } from '../entity-messages/entity-messages';
import type { EntityRecordTemplate } from '../entity-registry/entity-record-templates';
import {
  EntityAwardsService,
  findEntity,
  sameAward,
  type AwardKey,
  type AwardName,
} from '../entity-registry/entity-awards.service';
import type { WorkKind } from '../entity-registry/entity-registry.schema';
import {
  ADD_REVIEWED_WORK_SQL,
  DROP_FOUND_WORK_SQL,
  REVIEWED_WORK_LINK_SQL,
} from '../entity-registry/entity-work.sql';
import type {
  DecideTieRequest,
  ReportLink,
  ReviewWorkRequest,
  SentWorkRequest,
  SuggestWork,
} from './action-ties.contract';
import type { Reviewer } from './entity-review.contract';
import { EntityReviewWriter } from './entity-review.writer';
import { findRepository } from './github-repository';
import { reviewEntity, type StoredReviewEntity } from './review-entity';
import {
  FIND_APP_SQL,
  INSERT_WORK_REQUEST_SQL,
  LINKS_OF_WORK_SQL,
  RECORDS_OF_WORK_SQL,
  REMOVE_WORK_LINKS_SQL,
} from './work-requests.sql';

type Work = { kind: WorkKind; ref: string; title: string };
type Award = AwardName & { title: string };
type Link = AwardName & { status: 'suggested' | 'confirmed' };
type CheckedRequest = { work: Work; award: Award | null };
export type OpenWorkRequest = CheckedRequest & {
  id: string;
  kind: SentWorkRequest['kind'];
  entityId: string;
  evidenceUrl: string;
};
export type WorkQueueRow = CheckedRequest & {
  id: string;
  kind: SentWorkRequest['kind'];
  submittedAt: Date;
  entity: StoredReviewEntity;
  work: ReviewWorkRequest['work'];
  links: Link[];
  evidenceUrl: string;
};

/** Requests about an entity's work: something missing, or a wrong link to an award (#892). */
@Injectable()
export class WorkRequestsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly awards: EntityAwardsService,
    private readonly writer: EntityReviewWriter,
  ) {}

  /** What a request names, looked up before anything is stored. */
  async check(
    slug: string,
    network: Reviewer['network'],
    input: SuggestWork | ReportLink,
  ): Promise<CheckedRequest> {
    const entity = await findEntity(this.db, slug);
    if (input.kind === 'suggest_work') {
      const [found, award] = await Promise.all([
        this.findWork(input.work),
        input.award ? this.findAward(entity, input.award) : null,
      ]);
      const records = await this.records(entity.id, found);
      const own = records.find(({ kind }) => kind === found.kind);
      const work = { ...found, ref: own?.ref ?? found.ref };
      const recorded = award
        ? (await this.linksTo(entity.id, network, work, award)).some(
            ({ status }) => status === 'confirmed',
          )
        : records.length > 0;
      if (recorded) throw new ConflictException('This is on record already');
      return { work, award };
    }
    const award = await this.findAward(entity, input.award);
    const reported = { ...input.work, title: await this.title(input.work) };
    for (const { kind, ref } of await this.records(entity.id, reported)) {
      if (kind !== reported.kind) continue;
      const work = { ...reported, ref };
      if ((await this.linksTo(entity.id, network, work, award)).length)
        return { work, award };
    }
    throw new ConflictException('This link is not on record');
  }

  async insert(
    m: EntityManager,
    claim: { entityId: string; claimId: string; network: Reviewer['network'] },
    { kind, evidenceUrl }: SuggestWork | ReportLink,
    { work, award }: CheckedRequest,
  ): Promise<SentWorkRequest> {
    const [row] = await m.query<{ id: string; submittedAt: Date }[]>(
      INSERT_WORK_REQUEST_SQL,
      [
        claim.entityId,
        claim.claimId,
        claim.network,
        kind,
        work.kind,
        work.ref,
        work.title,
        award?.awardSource ?? null,
        award?.awardId ?? null,
        award?.title ?? null,
        evidenceUrl,
      ],
    );
    if (!row) throw new ConflictException('This request is waiting already');
    return { id: row.id, kind, submittedAt: row.submittedAt.toISOString() };
  }

  /** The queue's rows as a reviewer reads them. The awards themselves are not read again. */
  async describe(rows: WorkQueueRow[]): Promise<ReviewWorkRequest[]> {
    const ids = [...new Set(rows.map(({ entity }) => entity.id))];
    const names = new Map(
      await Promise.all(
        ids.map(async (id) => [id, await this.awards.namesOf(id)] as const),
      ),
    );
    return rows.map((row) => {
      const { named, nameOf } = names.get(row.entity.id);
      const key = row.award && named(row.award);
      const link = row.links.find((l) => sameAward(named(l), key));
      return {
        id: row.id,
        kind: row.kind,
        submittedAt: row.submittedAt.toISOString(),
        entity: reviewEntity(row.entity),
        work: row.work,
        award: row.award && {
          title: row.award.title,
          source: key && nameOf(key) ? key.source : null,
          id: key?.id ?? row.award.awardId,
          link: link?.status ?? null,
        },
        evidenceUrl: row.evidenceUrl,
      };
    });
  }

  /** `close` marks the request decided, and fails when someone else decided it first. */
  async decide(
    request: OpenWorkRequest,
    input: DecideTieRequest,
    reviewer: Reviewer,
    close: (m: EntityManager) => Promise<void>,
  ) {
    const { id, entityId, kind, work, award } = request;
    const details = { requestId: id, workKind: work.kind, workRef: work.ref };
    if (input.decision === 'refuse')
      return this.writer.decide(
        entityId,
        reviewer,
        'work_refused',
        input.reason,
        { ...details, kind, awards: award ? [nameOnly(award)] : [] },
        async (m) => {
          await close(m);
          await EntityMessages.queue(
            m,
            'work_refused',
            await EntityMessages.managers(m, [entityId]),
            { work: work.title, reason: input.reason },
          );
        },
      );
    // One award can be linked under two names: the withdrawal, and the proposal that asked for it.
    const wrong =
      kind === 'report_link'
        ? (await this.linksTo(entityId, reviewer.network, work, award)).map(
            nameOnly,
          )
        : [];
    let decision: 'work_added' | 'work_linked' | 'work_unlinked' = 'work_added';
    if (kind === 'report_link') decision = 'work_unlinked';
    else if (award) decision = 'work_linked';
    return this.writer.decide(
      entityId,
      reviewer,
      decision,
      input.reason ?? 'Request approved',
      {
        ...details,
        kind,
        awards: award ? (wrong.length ? wrong : [nameOnly(award)]) : [],
      },
      async (m): Promise<EntityRecordTemplate> => {
        await close(m);
        const managers = await EntityMessages.managers(m, [entityId]);
        if (kind === 'report_link') {
          await this.unlink(m, request, reviewer, wrong);
          const values = { work: work.title, award: award.title };
          await EntityMessages.queue(m, 'work_unlinked', managers, values);
          return { key: 'work_unlinked', params: values };
        }
        await this.add(m, request, reviewer);
        await EntityMessages.queue(m, 'work_listed', managers, {
          work: work.title,
        });
        return award
          ? {
              key: 'work_linked',
              params: { work: work.title, award: award.title },
            }
          : { key: 'work_added', params: { work: work.title } };
      },
    );
  }

  private async add(
    m: EntityManager,
    { id, entityId, work, award, evidenceUrl }: OpenWorkRequest,
    reviewer: Reviewer,
  ) {
    const today = await EntityMessages.today(m);
    const evidence = `${evidenceUrl} (reviewed request ${id})`;
    const added = await m.query<unknown[]>(ADD_REVIEWED_WORK_SQL, [
      entityId,
      work.kind,
      work.ref,
      today,
      evidence,
    ]);
    await m.query(DROP_FOUND_WORK_SQL, [entityId]);
    if (!award) {
      if (!added.length)
        throw new ConflictException('This is on record already');
      return;
    }
    const linked = await m.query<unknown[]>(REVIEWED_WORK_LINK_SQL, [
      entityId,
      JSON.stringify([
        {
          ...nameOnly(award),
          kind: work.kind,
          ref: work.ref,
          network: reviewer.network,
          status: 'confirmed',
          reviewer: reviewer.stakeKey,
          reviewedOn: today,
          basis: 'lido_nation',
          recordedOn: today,
          evidence,
        },
      ]),
    ]);
    if (!linked.length)
      throw new ConflictException(
        'This link is on record already, or the entity no longer holds the award',
      );
  }

  private async unlink(
    m: EntityManager,
    { entityId, work }: OpenWorkRequest,
    reviewer: Reviewer,
    links: AwardName[],
  ) {
    const removed = await m.query<unknown[]>(REMOVE_WORK_LINKS_SQL, [
      entityId,
      reviewer.network,
      work.kind,
      work.ref,
      JSON.stringify(links),
    ]);
    if (!removed.length)
      throw new ConflictException('This link is no longer on record');
  }

  private async findWork(input: SuggestWork['work']): Promise<Work> {
    if (input.kind === 'github_repository') {
      const ref = await findRepository(input.address);
      return { kind: input.kind, ref, title: ref };
    }
    const found = await this.db.query<
      { label: string; name: string; exact: boolean }[]
    >(FIND_APP_SQL, [input.name]);
    const app =
      found.find(({ exact }) => exact) ??
      (found.length === 1 ? found[0] : undefined);
    if (!app)
      throw new UnprocessableEntityException(
        'There is no app with this name on the cardano.org leaderboard',
      );
    return { kind: input.kind, ref: app.label, title: app.name };
  }

  private async title({ kind, ref }: Omit<Work, 'title'>) {
    if (kind !== 'leaderboard_app') return ref;
    const found = await this.db.query<{ label: string; name: string }[]>(
      FIND_APP_SQL,
      [ref],
    );
    return found.find(({ label }) => label === ref)?.name ?? ref;
  }

  private async findAward(
    entity: Awaited<ReturnType<typeof findEntity>>,
    wanted: AwardKey,
  ): Promise<Award> {
    const missing = () =>
      new ConflictException('This award is not on the record of the entity');
    // The awards of a funding group are on its own page.
    if (entity.groups.length) throw missing();
    const { awards, sources, nameOf } = await this.awards.awardsOf(entity);
    const award = awards.find((held) => sameAward(held, wanted));
    if (award) {
      const name = nameOf(award);
      if (!name) throw missing();
      return { ...name, title: award.title?.trim() || award.id };
    }
    const unread = sources.some(
      ({ source, availability }) =>
        source === wanted.source && availability === 'unavailable',
    );
    if (unread)
      throw new ServiceUnavailableException(
        'The source of this award could not be read. Try again in a few minutes',
      );
    throw missing();
  }

  /** The links between a piece of work and one award, whichever of its names they use. */
  private async linksTo(
    entityId: string,
    network: Reviewer['network'],
    { kind, ref }: Omit<Work, 'title'>,
    award: AwardName,
  ): Promise<Link[]> {
    const [links, { named }] = await Promise.all([
      this.db.query<Link[]>(LINKS_OF_WORK_SQL, [entityId, network, kind, ref]),
      this.awards.namesOf(entityId),
    ]);
    return links.filter((link) => sameAward(named(link), named(award)));
  }

  private records(entityId: string, { kind, ref }: Work) {
    return this.db.query<Pick<Work, 'kind' | 'ref'>[]>(RECORDS_OF_WORK_SQL, [
      entityId,
      kind,
      ref,
    ]);
  }
}

const nameOnly = ({ awardSource, awardId }: AwardName): AwardName => ({
  awardSource,
  awardId,
});
