import { EntityMessages } from '../entity-messages/entity-messages';
import { siteOrigin } from '../common/site-origin';
import { ENTITY_NAME_SQL } from '../entity-registry/entities.sql';
import type { MessageLocale } from '../entity-messages/entity-message.contract';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import { EntityRecordsRepository } from '../entity-registry/entity-records.repository';
import type { Reviewer } from '../entity-review/entity-review.contract';
import {
  REVIEW_ENTITY_SQL,
  reviewEntity,
  websiteDomain,
  type StoredReviewEntity,
} from '../entity-review/review-entity';
import {
  entityPage,
  type EntityPageQuery,
} from '../entity-registry/entity-profile.contract';
import type {
  DecideEntityClaim,
  EntityManagerSummary,
  EntityMe,
  EntitySecondManager,
  OwnEntityClaim,
  ReviewClaim,
  SubmitEntityClaim,
} from './entity-claims.contract';
import { ClaimMailService } from './claim-mail.service';

const columns = `id::text, entity_id AS "entityId", code, name, role, email,
  published_code_url AS "publishedCodeUrl", note, authorised, state,
  submitted_at AS "submittedAt", email_confirmed_at AS "emailConfirmedAt",
  review_started_at AS "reviewStartedAt", decided_at AS "decidedAt", reason,
  ended_at AS "endedAt", ended_by AS "endedBy", end_reason AS "endReason"`;
/** Every claim still waiting for a reviewer, including one waiting for its email (spec 18 decision 4). */
export const CLAIM_QUEUE_SQL = `state IN ('submitted','in_review')`;
/** How long a confirmation link stays valid; the reviewer's "link sent" is derived from it. */
const LINK_TTL = `interval '24 hours'`;
// Reviewers only: the claimant's own read never carries who started the review.
const reviewColumns = `${columns}, stake_key AS "stakeKey",
  review_started_by AS "reviewStartedBy",
  CASE WHEN email_confirmed_at IS NULL THEN 'waiting_for_email'
    WHEN ${CLAIM_QUEUE_SQL} THEN state END AS "queueState",
  CASE WHEN email_confirmed_at IS NULL THEN token_expires_at-${LINK_TTL} END AS "emailLinkSentAt",
  CASE WHEN email_confirmed_at IS NULL THEN token_expires_at END AS "emailLinkExpiresAt",
  (SELECT ${REVIEW_ENTITY_SQL} FROM entities e WHERE e.id=c.entity_id) AS entity`;
type StoredReviewClaim = Omit<ReviewClaim, 'entity'> & {
  entity: StoredReviewEntity;
};
const reviewClaim = ({ entity, ...claim }: StoredReviewClaim): ReviewClaim => ({
  ...claim,
  entity: reviewEntity(entity),
});
const digest = (token: string) =>
  createHash('sha256').update(token).digest('hex');
type Entity = { id: string; name: string; website: string | null };

@Injectable()
export class EntityClaimsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly mail: ClaimMailService,
  ) {}

  private actor(stakeKey: string) {
    if (!stakeKey) throw new UnauthorizedException();
  }

  private async entity(
    m: Pick<EntityManager, 'query'>,
    slug: string,
  ): Promise<Entity> {
    const [entity] = await m.query<Entity[]>(
      `SELECT e.id, ${ENTITY_NAME_SQL} AS name,
      (SELECT value#>>'{}' FROM entity_details WHERE entity_id=e.id AND field='website') AS website
      FROM entities e JOIN entity_slugs s ON s.entity_id=e.id WHERE s.slug=$1`,
      [slug],
    );
    if (!entity) throw new NotFoundException();
    return entity;
  }

  /** Serializes one account's claim work on one entity without locking the entity row, which SMTP may hold for seconds. */
  private async lockActor(
    m: Pick<EntityManager, 'query'>,
    entityId: string,
    stakeKey: string,
  ) {
    await m.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))', [
      `entity-claim:${entityId}`,
      stakeKey,
    ]);
  }

  /** A committed counter survives a rejected request or SMTP failure. */
  private async rate(stakeKey: string, kind: 'code' | 'submit' | 'email') {
    this.actor(stakeKey);
    await this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))', [
        stakeKey,
        `entity-claim-${kind}`,
      ]);
      await m.query(
        `DELETE FROM entity_claim_rate_event WHERE created_at<=clock_timestamp()-interval '60 seconds'`,
      );
      const [{ count }] = await m.query<{ count: number }[]>(
        `SELECT count(*)::int AS count FROM entity_claim_rate_event WHERE stake_key=$1 AND kind=$2`,
        [stakeKey, kind],
      );
      if (count >= (kind === 'email' ? 1 : 5))
        throw new HttpException(
          'You are doing that too quickly. Wait a minute and try again.',
          429,
        );
      await m.query(
        'INSERT INTO entity_claim_rate_event(stake_key,kind) VALUES($1,$2)',
        [stakeKey, kind],
      );
    });
  }

  private async mayStart(
    m: Pick<EntityManager, 'query'>,
    entityId: string,
    stakeKey: string,
  ) {
    const rows = await m.query<unknown[]>(
      `SELECT id FROM entity_claims WHERE entity_id=$1 AND stake_key=$2 AND state IN ('submitted','in_review','approved')`,
      [entityId, stakeKey],
    );
    if (rows.length)
      throw new ConflictException(
        'You already have an open or approved claim on this profile.',
      );
  }

  async issueCode(slug: string, stakeKey: string) {
    await this.rate(stakeKey, 'code');
    return this.db.transaction(async (m) => {
      const entity = await this.entity(m, slug);
      await this.lockActor(m, entity.id, stakeKey);
      await this.mayStart(m, entity.id, stakeKey);
      await m.query(
        'DELETE FROM entity_claim_codes WHERE expires_at<=clock_timestamp()',
      );
      const [existing] = await m.query<{ code: string; expiresAt: Date }[]>(
        'SELECT code,expires_at AS "expiresAt" FROM entity_claim_codes WHERE entity_id=$1 AND stake_key=$2',
        [entity.id, stakeKey],
      );
      if (existing) return existing;
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const part = () =>
        Array.from(
          { length: 4 },
          () => alphabet[randomInt(alphabet.length)],
        ).join('');
      const code = `1694-claim-${part()}-${part()}`;
      const [issued] = await m.query<{ code: string; expiresAt: Date }[]>(
        `INSERT INTO entity_claim_codes(entity_id,stake_key,code,expires_at) VALUES($1,$2,$3,clock_timestamp()+interval '24 hours') RETURNING code,expires_at AS "expiresAt"`,
        [entity.id, stakeKey, code],
      );
      return issued;
    });
  }

  /** Returns the domain the email address was checked against, if the entity names one. */
  private checkEmail(entity: Entity, input: SubmitEntityClaim) {
    const domain = websiteDomain(entity.website);
    if (entity.website && !domain)
      throw new BadRequestException(
        'The organisation website needs review before a claim can be submitted.',
      );
    if (
      (domain && input.email.split('@')[1].toLowerCase() !== domain) ||
      (!domain && !input.note.trim())
    )
      throw new BadRequestException({
        statusCode: 400,
        message: domain
          ? 'Use an email address at the organisation’s own domain.'
          : 'Explain in the note how a claim can be checked without an organisation domain.',
        issues: [
          {
            location: 'body',
            path: domain ? 'email' : 'note',
            code: 'custom',
            message: domain
              ? `Use an address at ${domain}.`
              : 'A note is required for an entity without a domain.',
          },
        ],
      });
    return domain;
  }

  async submit(slug: string, stakeKey: string, input: SubmitEntityClaim) {
    await this.rate(stakeKey, 'submit');
    const before = await this.entity(this.db, slug);
    await this.mayStart(this.db, before.id, stakeKey);
    this.checkEmail(before, input);
    await this.rate(stakeKey, 'email');
    return this.db.transaction(async (m) => {
      const entity = await this.entity(m, slug);
      await this.lockActor(m, entity.id, stakeKey);
      await this.mayStart(m, entity.id, stakeKey);
      const checkedDomain = this.checkEmail(entity, input);
      const codes = await m.query<unknown[]>(
        `SELECT 1 FROM entity_claim_codes WHERE entity_id=$1 AND stake_key=$2 AND code=$3 AND expires_at>clock_timestamp()`,
        [entity.id, stakeKey, input.code],
      );
      if (!codes.length)
        throw new BadRequestException(
          'Issue a fresh claim code for this account and profile.',
        );
      const id = randomUUID(),
        token = randomBytes(32).toString('hex');
      // Send before writing: the claim's foreign key would otherwise hold a share lock on the entity row for the whole SMTP attempt.
      await this.mail.send(input.email, entity.name, id, token);
      await m.query(
        'DELETE FROM entity_claim_codes WHERE entity_id=$1 AND stake_key=$2',
        [entity.id, stakeKey],
      );
      await m.query(
        `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,note,authorised,token_hash,token_expires_at,message_locale,checked_domain) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true,$10,clock_timestamp()+${LINK_TTL},$11,$12)`,
        [
          id,
          entity.id,
          stakeKey,
          input.code,
          input.name,
          input.role,
          input.email,
          input.publishedCodeUrl,
          input.note,
          digest(token),
          input.locale ?? 'en',
          checkedDomain,
        ],
      );
      return this.own(m, id, stakeKey);
    });
  }

  private async own(
    m: Pick<EntityManager, 'query'>,
    id: string,
    stakeKey: string,
  ): Promise<OwnEntityClaim> {
    this.actor(stakeKey);
    const [claim] = await m.query<OwnEntityClaim[]>(
      `SELECT ${columns} FROM entity_claims WHERE id=$1 AND stake_key=$2`,
      [id, stakeKey],
    );
    if (!claim) throw new NotFoundException();
    return claim;
  }

  async read(id: string, stakeKey: string) {
    return this.own(this.db, id, stakeKey);
  }

  async resend(id: string, stakeKey: string) {
    await this.rate(stakeKey, 'email');
    return this.db.transaction(async (m) => {
      const [claim] = await m.query<{ email: string; entity_id: string }[]>(
        `SELECT email,entity_id FROM entity_claims WHERE id=$1 AND stake_key=$2 AND state='submitted' AND email_confirmed_at IS NULL FOR UPDATE`,
        [id, stakeKey],
      );
      if (!claim) throw new NotFoundException();
      const [{ name }] = await m.query<{ name: string }[]>(
        `SELECT ${ENTITY_NAME_SQL} AS name FROM entities e WHERE id=$1`,
        [claim.entity_id],
      );
      const token = randomBytes(32).toString('hex');
      await m.query(
        `UPDATE entity_claims SET token_hash=$2,token_expires_at=clock_timestamp()+${LINK_TTL} WHERE id=$1`,
        [id, digest(token)],
      );
      await this.mail.send(claim.email, name, id, token);
      return { sent: true };
    });
  }

  async confirm(id: string, token: string) {
    return this.db.transaction(async (m) => {
      const tokenHash = digest(token);
      const [before] = await m.query<{ entity_id: string }[]>(
        `SELECT entity_id FROM entity_claims WHERE id=$1 AND token_hash=$2 AND token_expires_at>clock_timestamp() AND state='submitted' AND email_confirmed_at IS NULL`,
        [id, tokenHash],
      );
      if (!before)
        throw new BadRequestException(
          'The confirmation link has expired or is unavailable.',
        );
      await m.query('SELECT id FROM entities WHERE id=$1 FOR UPDATE', [
        before.entity_id,
      ]);
      const [rows] = await m.query<[{ date: string }[], number]>(
        `UPDATE entity_claims SET email_confirmed_at=clock_timestamp(),token_hash=NULL,token_expires_at=NULL WHERE id=$1 AND token_hash=$2 AND token_expires_at>clock_timestamp() AND state='submitted' AND email_confirmed_at IS NULL RETURNING to_char(submitted_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS date`,
        [id, tokenHash],
      );
      if (!rows.length)
        throw new BadRequestException(
          'The confirmation link has expired or is unavailable.',
        );
      await EntityMessages.queue(
        m,
        'someone_asked',
        await EntityMessages.managers(m, [before.entity_id]),
        { date: rows[0].date },
      );
      return { confirmed: true };
    });
  }

  async me(slug: string, stakeKey?: string): Promise<EntityMe> {
    const entity = await this.entity(this.db, slug);
    // One snapshot: a manager removed between two reads must not be listed as one.
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const [row] = await m.query<
        {
          own: OwnEntityClaim | null;
          claimed: boolean;
          pending: boolean;
        }[]
      >(
        `SELECT
        (SELECT row_to_json(own_claim) FROM (SELECT ${columns} FROM entity_claims
          WHERE entity_id=$1 AND stake_key=$2
          ORDER BY (state='approved') DESC,submitted_at DESC,id DESC LIMIT 1) own_claim) AS own,
        EXISTS(SELECT 1 FROM entity_claims WHERE entity_id=$1 AND state='approved') AS claimed,
        EXISTS(SELECT 1 FROM entity_claims WHERE entity_id=$1 AND state IN ('submitted','in_review') AND email_confirmed_at IS NOT NULL) AS pending`,
        [entity.id, stakeKey ?? null],
      );
      const claimPending = row.pending;
      if (!stakeKey) return { state: 'not_signed_in', claimPending };
      const own = row.own;
      if (own?.state === 'approved')
        return {
          state: 'manager',
          claimPending,
          claim: own,
          ...(await this.managedWith(m, entity.id, stakeKey)),
        };
      if (own?.state === 'ended' && own.endedBy === 'Lido Nation')
        return {
          state: 'no_longer_manager',
          claimPending,
          removedAt: own.endedAt,
          reason: own.endReason,
        };
      // A manager who stopped reads the profile as any other account.
      if (own && own.state !== 'ended')
        return { state: 'claim', claimPending, claim: own };
      return {
        state: row.claimed ? 'managed_by_another' : 'no_claim',
        claimPending,
      };
    });
  }

  /** What one manager is told of the others (spec 18 section 7): never an email, a stake address, or who else asked. */
  private async managedWith(
    m: Pick<EntityManager, 'query'>,
    entityId: string,
    stakeKey: string,
  ) {
    const [row] = await m.query<
      {
        managers: EntityManagerSummary[];
        claimWaitingSince: Date | null;
        secondManager: EntitySecondManager | null;
      }[]
    >(
      `WITH managers AS (SELECT * FROM entity_claims WHERE entity_id=$1 AND state='approved')
      SELECT
      (SELECT jsonb_agg(jsonb_build_object('name',name,'role',role,'since',decided_at,'you',stake_key=$2) ORDER BY decided_at,id)
        FROM managers) AS managers,
      (SELECT max(submitted_at) FROM entity_claims WHERE entity_id=$1 AND stake_key<>$2
        AND state IN ('submitted','in_review') AND email_confirmed_at IS NOT NULL) AS "claimWaitingSince",
      (SELECT jsonb_build_object('name',name,'role',role,'since',decided_at) FROM managers
        WHERE stake_key<>$2 AND decided_at>(SELECT decided_at FROM managers WHERE stake_key=$2)
        ORDER BY decided_at DESC,id DESC LIMIT 1) AS "secondManager"`,
      [entityId, stakeKey],
    );
    return {
      managers: row.managers,
      claimWaitingSince: row.claimWaitingSince
        ? new Date(row.claimWaitingSince).toISOString()
        : null,
      secondManager: row.secondManager,
    };
  }

  /** Every open claim oldest first, including one still waiting for its email (spec 18 decision 4). */
  async queue(page: EntityPageQuery) {
    const open = CLAIM_QUEUE_SQL;
    const [rows, [{ total }]] = await Promise.all([
      this.db.query<StoredReviewClaim[]>(
        `SELECT ${reviewColumns} FROM entity_claims c WHERE ${open} ORDER BY submitted_at,id LIMIT $1 OFFSET $2`,
        [page.pageSize, (page.page - 1) * page.pageSize],
      ),
      this.db.query<{ total: number }[]>(
        `SELECT count(*)::int AS total FROM entity_claims WHERE ${open}`,
      ),
    ]);
    return entityPage(rows.map(reviewClaim), total, page);
  }

  private async reviewView(m: Pick<EntityManager, 'query'>, id: string) {
    const [claim] = await m.query<StoredReviewClaim[]>(
      `SELECT ${reviewColumns} FROM entity_claims c WHERE id=$1`,
      [id],
    );
    if (!claim) throw new NotFoundException();
    return reviewClaim(claim);
  }

  async reviewRead(id: string) {
    return this.reviewView(this.db, id);
  }

  async decide(id: string, reviewer: Reviewer, input: DecideEntityClaim) {
    const [claim] = await this.db.query<{ entityId: string }[]>(
      'SELECT entity_id AS "entityId" FROM entity_claims WHERE id=$1',
      [id],
    );
    if (!claim) throw new NotFoundException();
    return this.db.transaction(async (m) => {
      // All approvals lock the entity before the claim so concurrent managers increment safely.
      await m.query('SELECT id FROM entities WHERE id=$1 FOR UPDATE', [
        claim.entityId,
      ]);
      const [current] = await m.query<
        (OwnEntityClaim & { locale: MessageLocale })[]
      >(
        `SELECT ${columns}, message_locale AS locale FROM entity_claims WHERE id=$1 FOR UPDATE`,
        [id],
      );
      if (!current) throw new NotFoundException();
      if (current.emailConfirmedAt === null)
        throw new ConflictException(
          'You can decide once the claimant confirms the email address.',
        );
      const from =
        input.decision === 'start_review' ? 'submitted' : 'in_review';
      if (current.state !== from)
        throw new ConflictException(
          current.state === 'submitted'
            ? 'Start the review before you approve or decline this claim.'
            : 'This claim has already moved to another state.',
        );
      const transition = {
        start_review: { state: 'in_review', change: 'Claim review started' },
        approve: { state: 'approved', change: 'Claim approved' },
        decline: { state: 'declined', change: 'Claim declined' },
      }[input.decision];
      const { state, change } = transition;
      const reason = input.decision === 'decline' ? input.reason : change;
      const [[{ date }]] = await m.query<[{ date: string }[], number]>(
        `UPDATE entity_claims SET state=$2,review_started_at=COALESCE(review_started_at,clock_timestamp()),review_started_by=COALESCE(review_started_by,$4),decided_at=CASE WHEN $2='in_review' THEN NULL ELSE clock_timestamp() END,reason=$3 WHERE id=$1 RETURNING to_char(COALESCE(decided_at, review_started_at) AT TIME ZONE 'UTC','YYYY-MM-DD') AS date`,
        [
          id,
          state,
          input.decision === 'decline' ? reason : null,
          reviewer.stakeKey,
        ],
      );
      let recordId: string | null = null;
      if (state === 'approved') {
        const [{ count }] = await m.query<{ count: number }[]>(
          `WITH changed AS (UPDATE entities SET approved_claim_count=approved_claim_count+1
            WHERE id=$1 RETURNING approved_claim_count) SELECT approved_claim_count AS count FROM changed`,
          [claim.entityId],
        );
        const record = await new EntityRecordsRepository(m).appendTemplate(
          claim.entityId,
          {
            key: count === 1 ? 'claim_approved' : 'second_manager_approved',
            params: {},
          },
        );
        recordId = record.id;
      }
      await m.query(
        `INSERT INTO entity_review_audit(entity_id,network,reviewer_stake_address,decision,reason,details,record_id) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)`,
        [
          claim.entityId,
          reviewer.network,
          reviewer.stakeKey,
          `claim_${input.decision}`,
          reason,
          JSON.stringify({ claimId: id }),
          recordId,
        ],
      );
      const recipient = {
        kind: 'claim' as const,
        reference: id,
        email: current.email,
        locale: current.locale,
      };
      if (input.decision === 'start_review') {
        await EntityMessages.queue(m, 'claim_review_started', [recipient], {
          date,
          email: current.email,
        });
      } else {
        const [entity] = await m.query<{ slug: string; name: string }[]>(
          `SELECT slug, ${ENTITY_NAME_SQL} AS name FROM entities e WHERE id=$1`,
          [claim.entityId],
        );
        if (input.decision === 'decline') {
          const profileUrl = `${siteOrigin(reviewer.network)}/${current.locale}/entities/${entity.slug}`;
          await EntityMessages.queue(m, 'claim_declined', [recipient], {
            date,
            reason: input.reason,
            profileUrl,
            disputeUrl: `${profileUrl}/dispute`,
          });
        } else {
          await EntityMessages.queue(m, 'claim_approved', [recipient], {
            date,
          });
          await EntityMessages.queue(
            m,
            'second_manager_approved',
            await EntityMessages.managers(m, [claim.entityId], id),
            {
              date,
              entity: entity.name,
              name: current.name,
              role: current.role,
            },
          );
        }
      }
      return this.reviewView(m, id);
    });
  }
}
