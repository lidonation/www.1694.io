import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { readActionSummaries } from '../governance-actions/action-summaries';
import { canonicalActionId } from '../governance/action-id';
import { GatewayActions } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { VotingCenterNotices } from '../notifications/voting-center-notices';
import { NOTIFICATION_LOCK } from '../notifications/shared/notification-lock';
import type { RecordReply, Reply, ReplyPage } from './drep-reply.contract';

const canonical = (credential: string) =>
  DRep.from_bech32(credential).to_bech32(true);
const pageSize = 20;
const voteRows = z.array(z.object({ vote: z.string() }));

@Injectable()
export class DrepReplyService {
  private readonly logger = new Logger(DrepReplyService.name);

  constructor(
    private readonly db: DataSource,
    private readonly chain: BlockfrostService,
    private readonly gateway: GatewayActions,
    private readonly notices: VotingCenterNotices,
  ) {}

  /** Whether the DRep cast Yes, No or Abstain on the action, per the gateway's vote record. */
  private async hasVoted(drep: string, action: string): Promise<boolean> {
    try {
      const answer = await this.chain.readGatewayGovernance<unknown>('votes', {
        voter_role: 'drep',
        voter: drep,
        proposal: canonicalActionId(action),
        limit: 100,
      });
      const rows = voteRows.parse(answer.data);
      return rows.some((row) =>
        ['yes', 'no', 'abstain'].includes(row.vote.toLowerCase()),
      );
    } catch (error) {
      this.logger.warn(
        `DRep votes unavailable for a reply (${gatewayFailureReason(error)})`,
      );
      throw new ServiceUnavailableException('Votes could not be read');
    }
  }

  async read(credential: string, action: string) {
    const [reply] = await this.db.query<Reply[]>(
      'SELECT id, text FROM voting_center_drep_reply WHERE author = $1 AND action = $2',
      [canonical(credential), action],
    );
    return { reply: reply ?? null };
  }

  async post(credential: string, action: string, text: string) {
    const author = canonical(credential);
    if (!(await this.hasVoted(author, action)))
      throw new ForbiddenException('Voting Center vote required');
    const [posted] = await this.db.query<Reply[]>(
      `INSERT INTO voting_center_drep_reply (id, author, action, text)
       VALUES ($1, $2, $3, $4) ON CONFLICT (author, action) DO NOTHING RETURNING id, text`,
      [randomUUID(), author, action, text],
    );
    if (!posted) throw new ConflictException('Reply already posted');
    return { id: posted.id, text: posted.text };
  }

  async edit(credential: string, action: string, id: string, text: string) {
    const [reply] = await this.db.query<Reply[]>(
      `WITH edited AS (
        UPDATE voting_center_drep_reply SET text = $4 WHERE author = $1 AND action = $2 AND id = $3
        RETURNING id, text
      ) SELECT id, text FROM edited`,
      [canonical(credential), action, id, text],
    );
    if (!reply) throw new NotFoundException('Reply not found');
    return reply;
  }

  /** Removes the reply and, with it, every notice and unsent chat message quoting it. */
  async remove(credential: string, action: string, id: string) {
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const [reply] = await db.query<{ id: string }[]>(
        `WITH removed AS (
          DELETE FROM voting_center_drep_reply WHERE author = $1 AND action = $2 AND id = $3 RETURNING id
        ) SELECT id FROM removed`,
        [canonical(credential), action, id],
      );
      if (!reply) throw new NotFoundException('Reply not found');
      await this.notices.rollback({ kind: 'ReplyRemoved', replyId: id }, db);
    });
  }

  async record(delegatedTo: string, page: number): Promise<ReplyPage> {
    const rows = await this.db.query<Omit<RecordReply, 'title'>[]>(
      `SELECT id, action, text FROM voting_center_drep_reply
       WHERE author = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
      [delegatedTo, pageSize + 1, (page - 1) * pageSize],
    );
    const shown = rows.slice(0, pageSize);
    // Titles are decoration; a gateway gap leaves them null, never the replies.
    const summaries = await readActionSummaries(
      this.gateway,
      shown.map((reply) => reply.action),
      null,
    ).catch((error) => {
      this.logger.warn(
        `Reply titles unavailable (${gatewayFailureReason(error)})`,
      );
      return new Map<string, { title: string | null }>();
    });
    return {
      replies: shown.map((reply) => ({
        ...reply,
        title: summaries.get(reply.action.toLowerCase())?.title ?? null,
      })),
      hasMore: rows.length > pageSize,
    };
  }
}
