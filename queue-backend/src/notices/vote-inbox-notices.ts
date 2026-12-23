import { Processor } from '@nestjs/bullmq';
import { HttpException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { drepIdAliasKey } from '../governance-core/governance/drep-stake.util';
import {
  GatewayActions,
  mapBounded,
} from '../governance-core/governance/gateway-actions';
import { gatewayFailureReason } from '../action-surveys/shared/gateway-failure';
import { readActionSummaries } from '../governance-core/governance-actions/action-summaries';
import { proposalVoteNotification } from '../governance-core/notifications/interaction-notifications';
import { stakeAddressBech32 } from '../governance-core/voter/stake-address';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { Held, NoticeJob, NoticeFailure } from './notice-job';

const PAGE = 100;
const ACTIVE_SIGNER_MS = 14 * 24 * 60 * 60 * 1000;
const FIRST_RUN_MS = 60 * 60 * 1000;

const voteRow = z.object({
  tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  proposal_tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  proposal_cert_index: z.number().int().nonnegative(),
  voter: z.string().min(1),
  vote: z.string().min(1),
  voted_at: z.string().refine((at) => !Number.isNaN(Date.parse(at))),
});
type GatewayDrepVote = z.infer<typeof voteRow>;
type Signer = { id: number; stakeKey: string; voterId: string | null };
type NewVotes = {
  votes: GatewayDrepVote[];
  through: Date;
  /** Rows newer than the last run that are not a vote this job can read. */
  unreadable: number;
};

const actionRef = (vote: GatewayDrepVote) =>
  `${vote.proposal_tx_hash}#${vote.proposal_cert_index}`;

/** One vote, however often it is read; the same in every process and every run. */
const voteKey = (vote: GatewayDrepVote) =>
  `${vote.tx_hash}:${actionRef(vote)}:${drepIdAliasKey(vote.voter)}`;

/**
 * Notifies each recently active signer of the votes its DRep cast since the last run.
 * The notices and the watermark are written in one transaction, and a vote has one key
 * per recipient, so a run that stops halfway or overlaps another never repeats one. The
 * watermark stays put while any signer's delegation cannot be read.
 */
@Processor(Queues.VOTE_INBOX_NOTICES, { metrics: WORKER_METRICS })
export class VoteInboxNotices extends NoticeJob {
  constructor(
    private readonly db: DataSource,
    private readonly chain: BlockfrostService,
    private readonly gateway: GatewayActions,
  ) {
    super();
  }

  async run(now: Date) {
    const held = new Held();
    const [watermark]: { through: Date }[] = await this.db.query(
      'SELECT through FROM notification_vote_watermark',
    );
    const { votes, through, unreadable } = await this.readNewVotes(
      watermark?.through ?? null,
    );
    if (unreadable)
      held.add(new NoticeFailure('unreadable vote row'), unreadable);
    if (!votes.length) {
      await this.write([], through);
      return held.settle({ votes: 0, notices: 0 });
    }
    const signers: Signer[] = await this.db.query(
      `SELECT id, "stakeKey", "voterId" FROM signature
      WHERE "stakeKey" <> '' AND "lastSignedIn" >= $1 ORDER BY id`,
      [new Date(now.getTime() - ACTIVE_SIGNER_MS)],
    );
    const { targets, unread } = await this.delegationTargets(signers, held);
    const byDrep = new Map<string, GatewayDrepVote[]>();
    for (const vote of votes) {
      const key = drepIdAliasKey(vote.voter);
      byDrep.set(key, [...(byDrep.get(key) ?? []), vote]);
    }
    const deliveries = signers.flatMap((signer) => {
      const target = targets.get(signer.id);
      if (!target) return [];
      const key = drepIdAliasKey(target);
      if (signer.voterId && drepIdAliasKey(signer.voterId) === key) return [];
      return (byDrep.get(key) ?? []).map((vote) => ({ signer, vote }));
    });
    const titles = await this.actionTitles(deliveries.map((d) => d.vote));
    const notices = await this.write(
      deliveries.map(({ signer, vote }) => ({
        ...proposalVoteNotification(
          Date.parse(vote.voted_at),
          vote.voter,
          vote.vote,
          titles.get(actionRef(vote)),
        ),
        recipient: String(signer.id),
        voteKey: voteKey(vote),
        at: vote.voted_at,
      })),
      unread ? null : through,
    );
    return held.settle({ votes: votes.length, notices });
  }

  /** Writes the notices not written yet, and the watermark with them; returns how many. */
  private write(
    notices: (ReturnType<typeof proposalVoteNotification> & {
      recipient: string;
      voteKey: string;
      at: string;
    })[],
    through: Date | null,
  ): Promise<number> {
    return this.db.transaction(async (db) => {
      const written: unknown[] = notices.length
        ? await db.query(
            `INSERT INTO notification (recipient, "voteKey", title, message, type, content, "createdAt")
            SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::notification_type_enum[], $6::jsonb[], $7::timestamp[])
            ON CONFLICT (recipient, "voteKey") DO NOTHING RETURNING id`,
            [
              notices.map((n) => n.recipient),
              notices.map((n) => n.voteKey),
              notices.map((n) => n.title),
              notices.map((n) => n.message),
              notices.map((n) => n.type),
              notices.map((n) => JSON.stringify(n.content)),
              notices.map((n) => new Date(n.at)),
            ],
          )
        : [];
      if (through)
        await db.query(
          `INSERT INTO notification_vote_watermark (through) VALUES ($1)
          ON CONFLICT (id) DO UPDATE
          SET through = GREATEST(notification_vote_watermark.through, excluded.through)`,
          [through],
        );
      return written.length;
    });
  }

  /** DRep votes after `since`, newest first; a first run reads the last hour. */
  private async readNewVotes(since: Date | null): Promise<NewVotes> {
    const votes: GatewayDrepVote[] = [];
    let unreadable = 0;
    let floor = since?.getTime() ?? null;
    let after: string | null = null;
    const seen = new Set<string>();
    for (;;) {
      const answer = await this.chain.readGatewayGovernance<unknown>('votes', {
        voter_role: 'drep',
        order: 'desc',
        limit: PAGE,
        ...(after ? { after } : {}),
      });
      const lowest = (floor ??= Date.parse(answer.updated_at) - FIRST_RUN_MS);
      const rows = z
        .array(z.unknown())
        .parse(answer.data)
        .map((raw) => voteRow.safeParse(raw));
      // A page with nothing readable is a changed gateway contract, not a bad row:
      // stop here rather than walk the whole history past it.
      if (rows.length && !rows.some((row) => row.success))
        throw new NoticeFailure('gateway vote rows are unreadable');
      const old = rows.findIndex(
        (row) => row.success && Date.parse(row.data.voted_at) <= lowest,
      );
      for (const row of old < 0 ? rows : rows.slice(0, old))
        if (row.success) votes.push(row.data);
        else unreadable++;
      after = answer.next_cursor ?? null;
      if (!after || old >= 0)
        return {
          votes,
          unreadable,
          // The newest vote read, never the gateway's sync time: a block indexed after
          // that time can carry an earlier block time.
          through: new Date(votes[0]?.voted_at ?? lowest),
        };
      if (seen.has(after)) throw new NoticeFailure('repeated vote cursor');
      seen.add(after);
    }
  }

  /**
   * Each signer's current DRep. An address the provider does not know (404) or rejects
   * as malformed (400) has none, so one bad row cannot hold the watermark for good.
   */
  private async delegationTargets(signers: Signer[], held: Held) {
    let unread = 0;
    const targets = await mapBounded(signers, async (signer) => {
      try {
        const info = (await this.chain.getStakeAddressInfo(
          stakeAddressBech32(signer.stakeKey),
        )) as { drep_id?: string | null } | null;
        return info?.drep_id ?? null;
      } catch (error) {
        if (
          error instanceof HttpException &&
          [400, 404].includes(error.getStatus())
        )
          return null;
        unread++;
        held.add(error);
        return null;
      }
    });
    return {
      unread,
      targets: new Map(signers.map((signer, i) => [signer.id, targets[i]])),
    };
  }

  /** Titles are decoration: without them a notice says "this proposal". */
  private async actionTitles(
    votes: GatewayDrepVote[],
  ): Promise<Map<string, string | null>> {
    if (!votes.length) return new Map();
    try {
      const summaries = await readActionSummaries(
        this.gateway,
        [...new Set(votes.map(actionRef))],
        null,
      );
      return new Map(
        [...summaries].map(([ref, summary]) => [ref, summary.title]),
      );
    } catch (error) {
      this.logger.warn(
        `Vote notification titles unavailable (${gatewayFailureReason(error)})`,
      );
      return new Map();
    }
  }
}
