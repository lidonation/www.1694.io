import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import {
  actionByRefJoin,
  TITLE_SQL,
} from '../governance-actions/governance-actions.sql';
import type { RecordReply, Reply, ReplyPage } from './drep-reply.contract';

const canonical = (credential: string) =>
  DRep.from_bech32(credential).to_bech32(true);
const pageSize = 20;

@Injectable()
export class DrepReplyService {
  constructor(private readonly db: DataSource) {}

  async read(credential: string, action: string) {
    const [reply] = await this.db.query<Reply[]>(
      'SELECT id, text FROM voting_center_drep_reply WHERE author = $1 AND action = $2',
      [canonical(credential), action],
    );
    return { reply: reply ?? null };
  }

  async post(credential: string, action: string, text: string) {
    const drep = DRep.from_bech32(credential);
    const author = drep.to_bech32(true);
    const [hash, index] = action.split('#');
    const [result] = await this.db.query<
      { has_vote: boolean; id: string | null; text: string | null }[]
    >(
      `WITH eligible AS (
        SELECT EXISTS (SELECT 1 FROM proposals p JOIN proposal_votes v ON v.proposal_id = p.id
          WHERE p.tx_hash = $4 AND p.cert_index = $5 AND v.voter_role = 'drep'
            AND v.voter = ANY($6) AND lower(v.vote) IN ('yes', 'no', 'abstain')) AS has_vote
      ), posted AS (
        INSERT INTO voting_center_drep_reply (id, author, action, text)
        SELECT $1, $2, $3, $7 FROM eligible WHERE has_vote
        ON CONFLICT (author, action) DO NOTHING RETURNING id, text
      ) SELECT has_vote, posted.id, posted.text FROM eligible LEFT JOIN posted ON true`,
      [
        randomUUID(),
        author,
        action,
        hash,
        index,
        [author, drep.to_bech32(false)],
        text,
      ],
    );
    if (!result.has_vote)
      throw new ForbiddenException('Voting Center vote required');
    if (!result.id || result.text === null)
      throw new ConflictException('Reply already posted');
    return { id: result.id, text: result.text };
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

  async remove(credential: string, action: string, id: string) {
    const [reply] = await this.db.query<{ id: string }[]>(
      `WITH removed AS (
        DELETE FROM voting_center_drep_reply WHERE author = $1 AND action = $2 AND id = $3 RETURNING id
      ) SELECT id FROM removed`,
      [canonical(credential), action, id],
    );
    if (!reply) throw new NotFoundException('Reply not found');
  }

  async record(delegatedTo: string, page: number): Promise<ReplyPage> {
    const rows = await this.db.query<RecordReply[]>(
      `SELECT reply.id, reply.action, reply.text, ${TITLE_SQL} AS title
       FROM (
         SELECT id, action, text, created_at FROM voting_center_drep_reply
         WHERE author = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3
       ) reply ${actionByRefJoin('reply.action')}
       ORDER BY reply.created_at DESC, reply.id DESC`,
      [delegatedTo, pageSize + 1, (page - 1) * pageSize],
    );
    return {
      replies: rows.slice(0, pageSize),
      hasMore: rows.length > pageSize,
    };
  }
}
