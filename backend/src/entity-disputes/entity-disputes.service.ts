import {
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHmac, randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import type { Reviewer } from '../entity-review/entity-review.contract';
import { entityNetwork } from '../entity-registry/entity-network';
import { disputeClientBucket } from './dispute-client';
import {
  escapeDisputeText,
  type DisputeInput,
  type DisputeQueue,
  type DisputeReceipt,
  type DisputeRow,
} from './entity-disputes.contract';

export class DisputeRateLimitException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(
      {
        statusCode: 429,
        message: 'Please wait before sending another dispute.',
        retryAfterSeconds,
      },
      429,
    );
  }
}
const limits = { client: 5, entity: 20, windowSeconds: 60 } as const;
const columns = `reference,entity_id AS "entityId",network,subject,text,email,
  account_stake_address AS account,state,submitted_at::text AS "submittedAt",
  closed_at::text AS "closedAt",outcome`;
function privateView(row: DisputeRow): DisputeRow {
  return {
    ...row,
    text: escapeDisputeText(row.text),
    email: escapeDisputeText(row.email),
    account: row.account === null ? null : escapeDisputeText(row.account),
    outcome: row.outcome === null ? null : escapeDisputeText(row.outcome),
  };
}

@Injectable()
export class EntityDisputesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
  ) {}

  /** Keyed so a stored bucket cannot be brute-forced back to an address. */
  private clientBucket(network: string, client: string) {
    const secret = this.config.get<string>('JWT_SECRET');
    if (!secret)
      throw new ServiceUnavailableException(
        'The client cannot be established.',
      );
    const digest = createHmac('sha256', secret)
      .update(`entity-disputes:client:${disputeClientBucket(client)}`)
      .digest('hex');
    return `${network}:client:${digest}`;
  }

  private async rate(m: EntityManager, bucket: string, limit: number) {
    await m.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))', [
      'entity-disputes',
      bucket,
    ]);
    const [quota] = await m.query<Array<{ count: number; retry: number }>>(
      `SELECT count(*)::int AS count,
       GREATEST(1,ceil(extract(epoch FROM min(created_at)+$2*interval '1 second'-clock_timestamp())))::int AS retry
       FROM entity_dispute_rate_events WHERE bucket=$1 AND created_at>clock_timestamp()-$2*interval '1 second'`,
      [bucket, limits.windowSeconds],
    );
    if (quota.count >= limit) throw new DisputeRateLimitException(quota.retry);
    await m.query('INSERT INTO entity_dispute_rate_events(bucket) VALUES($1)', [
      bucket,
    ]);
  }

  async submit(
    slug: string,
    input: DisputeInput,
    client: string,
    account?: string,
  ): Promise<DisputeReceipt> {
    const network = entityNetwork(this.config);
    if (input.claimId !== undefined) {
      if (!account) throw new UnauthorizedException();
      throw new ServiceUnavailableException(
        'Claim attachments are not available until entity claims can be checked.',
      );
    }
    const clientBucket = this.clientBucket(network, client);
    return this.db.transaction(async (m) => {
      const [entity] = await m.query<Array<{ id: string }>>(
        'SELECT entity_id AS id FROM entity_slugs WHERE slug=$1',
        [slug],
      );
      if (!entity) throw new NotFoundException('Unknown entity');
      // A single order for both locks makes cross-entity client requests deadlock-free.
      await this.rate(m, clientBucket, limits.client);
      await this.rate(m, `${network}:entity:${entity.id}`, limits.entity);
      const reference = `dsp_${randomUUID()}`;
      await m.query(
        `INSERT INTO entity_disputes(reference,entity_id,network,subject,text,email,account_stake_address)
        VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [
          reference,
          entity.id,
          network,
          input.subject,
          input.text,
          input.email,
          account ?? null,
        ],
      );
      await m.query(
        "DELETE FROM entity_dispute_rate_events WHERE created_at<=clock_timestamp()-$1*interval '1 second'",
        [limits.windowSeconds],
      );
      return { reference };
    });
  }

  async list(reviewer: Reviewer, page: DisputeQueue) {
    const rows = await this.db.query<DisputeRow[]>(
      `SELECT ${columns} FROM entity_disputes
      WHERE network=$1 AND state=$2 ORDER BY submitted_at,reference LIMIT $3 OFFSET $4`,
      [
        reviewer.network,
        page.state,
        page.pageSize,
        (page.page - 1) * page.pageSize,
      ],
    );
    return {
      data: rows.map(privateView),
      page: page.page,
      pageSize: page.pageSize,
    };
  }

  async open(reference: string, reviewer: Reviewer) {
    const [row] = await this.db.query<DisputeRow[]>(
      `SELECT ${columns} FROM entity_disputes WHERE reference=$1 AND network=$2`,
      [reference, reviewer.network],
    );
    if (!row) throw new NotFoundException();
    return privateView(row);
  }

  close(reference: string, outcome: string, reviewer: Reviewer) {
    return this.db.transaction(async (m) => {
      const [row] = await m.query<Array<{ state: string }>>(
        'SELECT state FROM entity_disputes WHERE reference=$1 AND network=$2 FOR UPDATE',
        [reference, reviewer.network],
      );
      if (!row) throw new NotFoundException();
      if (row.state !== 'open')
        throw new ConflictException('This dispute is already closed.');
      await m.query(
        "UPDATE entity_disputes SET state='closed',closed_at=clock_timestamp(),outcome=$2 WHERE reference=$1",
        [reference, outcome],
      );
      await m.query(
        'INSERT INTO entity_dispute_reviews(reference,reviewer_stake_address,outcome) VALUES($1,$2,$3)',
        [reference, reviewer.stakeKey, outcome],
      );
      return { reference };
    });
  }
}
