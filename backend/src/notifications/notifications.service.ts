import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { z } from 'zod';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { inboxNotice } from './interaction-notifications';
import { plain, type NoticeContent } from './shared/notice-content';
import { createNotificationDto } from 'src/dto/createNotificationDto';
import { Signature } from 'src/entities/signatures.entity';
import { readActionSummaries } from 'src/governance-actions/action-summaries';
import { drepIdAliasKey } from 'src/governance/drep-stake.util';
import { GatewayActions, mapBounded } from 'src/governance/gateway-actions';
import { gatewayFailureReason } from 'src/governance/gateway-failure';
import { NotificationRepository } from 'src/repository/voltaire/notifications.repository';
import { SignatureRepository } from 'src/repository/voltaire/signature.repository';
import { SynctimeRepository } from 'src/repository/voltaire/synctime.repository';
import { stakeAddressBech32 } from 'src/voter/stake-address';

const PAGE = 100;
const ACTIVE_SIGNER_MS = 14 * 24 * 60 * 60 * 1000;
const FIRST_RUN_MS = 60 * 60 * 1000;
const TIMELINE_WINDOW_MS = 5 * 24 * 60 * 60 * 1000;

const voteRow = z.object({
  proposal_tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  proposal_cert_index: z.number().int().nonnegative(),
  voter: z.string().min(1),
  vote: z.string().min(1),
  voted_at: z.string().min(1),
});
type GatewayDrepVote = z.infer<typeof voteRow>;

const actionRef = (vote: GatewayDrepVote) =>
  `${vote.proposal_tx_hash}#${vote.proposal_cert_index}`;

function validDate(value: string | Date | null | undefined): Date | null {
  const time =
    value instanceof Date ? value.getTime() : Date.parse(value ?? '');
  return Number.isFinite(time) ? new Date(time) : null;
}

/** The gateway's choice as the translated vote labels name it; anything else stays as sent. */
const voteChoice = (vote: string) =>
  ['Yes', 'No', 'Abstain'].find(
    (choice) => choice.toLowerCase() === vote.toLowerCase(),
  ) ?? vote;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly notificationRepository: NotificationRepository,
    private readonly signatureRepository: SignatureRepository,
    private readonly synctimeRepository: SynctimeRepository,
    private readonly chain: BlockfrostService,
    private readonly gateway: GatewayActions,
  ) {}

  async getNotifications(ownerId: string) {
    const notifications =
      await this.notificationRepository.findByRecipient(ownerId);

    // Sort by date(latest) and isRead
    notifications.sort((a, b) => {
      if (a.isRead && !b.isRead) {
        return 1;
      }
      if (!a.isRead && b.isRead) {
        return -1;
      }
      return b.createdAt.getTime() - a.createdAt.getTime();
    });

    return notifications;
  }

  async createNotification(
    content: createNotificationDto & { content?: NoticeContent },
    ownerId: number,
    creationTime?: Date,
  ) {
    // First check if the owner exists
    const owner = await this.signatureRepository.findById(ownerId);
    if (!owner) {
      throw new HttpException('Owner not found', HttpStatus.NOT_FOUND);
    }

    return this.notificationRepository.createNotification({
      ...content,
      createdAt: creationTime || new Date(),
      recipient: Number(ownerId),
    });
  }

  async markNotificationAsRead(notificationId: string) {
    const notification =
      await this.notificationRepository.findById(notificationId);
    if (!notification) {
      throw new HttpException('Notification not found', HttpStatus.NOT_FOUND);
    }

    return this.notificationRepository.markAsRead(notificationId);
  }

  async markNotificationAsUnread(notificationId: string) {
    const notification =
      await this.notificationRepository.findById(notificationId);
    if (!notification) {
      throw new HttpException('Notification not found', HttpStatus.NOT_FOUND);
    }

    return this.notificationRepository.markAsUnread(notificationId);
  }

  async deleteNotification(notificationId: string) {
    const notification =
      await this.notificationRepository.findById(notificationId);
    if (!notification) {
      throw new HttpException('Notification not found', HttpStatus.NOT_FOUND);
    }

    return this.notificationRepository.delete(notificationId);
  }

  async bulkDeleteNotifications(notificationIds: string[]) {
    const notifications =
      await this.notificationRepository.findByIds(notificationIds);
    if (!notifications || notifications.length === 0) {
      throw new HttpException('Notifications not found', HttpStatus.NOT_FOUND);
    }

    return this.notificationRepository.bulkDelete(notificationIds);
  }

  /**
   * Notifies each recently active signer of the votes its DRep cast since the
   * last run. The run reads DRep votes newest first and stops at the watermark,
   * which advances only after every notification is written: a gateway
   * failure defers the whole run to the next hour.
   */
  async processVoteNotifications(): Promise<void> {
    let votes: GatewayDrepVote[];
    let through: Date;
    let signers: Signature[];
    let targets: Map<number, string | null>;
    try {
      const [synctime] = await this.synctimeRepository.getLatest();
      ({ votes, through } = await this.readNewVotes(
        validDate(synctime?.lastSyncTime),
      ));
      if (!votes.length) {
        await this.synctimeRepository.updateSyncTime(through);
        return;
      }
      const cutoff = Date.now() - ACTIVE_SIGNER_MS;
      signers = ((await this.signatureRepository.findAll()) ?? []).filter(
        (s) => s.stakeKey && new Date(s.lastSignedIn).getTime() >= cutoff,
      );
      targets = await this.delegationTargets(signers);
    } catch (error) {
      this.logger.warn(
        `Vote notifications deferred (${gatewayFailureReason(error)})`,
      );
      return;
    }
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
    for (const { signer, vote } of deliveries) {
      const votedAt = new Date(vote.voted_at);
      await this.createNotification(
        this.newVoteOnProposalNotification(
          votedAt.getTime(),
          vote.voter,
          vote.vote,
          titles.get(actionRef(vote)),
        ),
        signer.id,
        votedAt,
      );
    }
    await this.synctimeRepository.updateSyncTime(through);
  }

  private async readNewVotes(
    since: Date | null,
  ): Promise<{ votes: GatewayDrepVote[]; through: Date }> {
    const votes: GatewayDrepVote[] = [];
    let floor = since?.getTime() ?? null;
    let after: string | null = null;
    // The watermark is the newest vote read, never the gateway's sync time: a
    // block indexed after that time can carry an earlier block time.
    const read = (lowest: number) => ({
      votes,
      through: new Date(votes.length ? votes[0].voted_at : lowest),
    });
    const seen = new Set<string>();
    for (;;) {
      const answer = await this.chain.readGatewayGovernance<unknown>('votes', {
        voter_role: 'drep',
        order: 'desc',
        limit: PAGE,
        ...(after ? { after } : {}),
      });
      const lowest = (floor ??= Date.parse(answer.updated_at) - FIRST_RUN_MS);
      const page = z.array(z.unknown()).parse(answer.data);
      const rows = page.flatMap((raw) => {
        const row = voteRow.safeParse(raw);
        return row.success && !Number.isNaN(Date.parse(row.data.voted_at))
          ? [row.data]
          : [];
      });
      // A page with nothing readable is a changed gateway contract, not a bad row:
      // stop here rather than walk the whole history past it.
      if (page.length && !rows.length)
        throw new Error('Gateway vote rows are unreadable');
      if (rows.length < page.length)
        this.logger.warn(
          `Skipped ${page.length - rows.length} malformed gateway vote rows`,
        );
      const fresh = rows.filter((row) => Date.parse(row.voted_at) > lowest);
      votes.push(...fresh);
      after = answer.next_cursor ?? null;
      if (!after || fresh.length < rows.length) return read(lowest);
      if (seen.has(after)) throw new Error('Repeated vote cursor');
      seen.add(after);
    }
  }

  /**
   * Each signer's current DRep. An address the provider does not know (404)
   * or rejects as malformed (400) has none, so one bad row cannot hold back
   * every other signer's notifications.
   */
  private async delegationTargets(
    signers: Signature[],
  ): Promise<Map<number, string | null>> {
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
        throw error;
      }
    });
    return new Map(signers.map((signer, i) => [signer.id, targets[i]]));
  }

  private async actionTitles(
    votes: GatewayDrepVote[],
  ): Promise<Map<string, string | null>> {
    if (!votes.length) return new Map();
    try {
      const summaries = await readActionSummaries(
        this.gateway,
        votes.map(actionRef),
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

  newVoteOnProposalNotification(
    timeVoted: number,
    drepId: string,
    voteType: string,
    actionTitle?: string | null,
  ) {
    const link = `/dreps/${drepId}?start=${timeVoted - TIMELINE_WINDOW_MS}&end=${timeVoted}`;
    const title = plain((actionTitle ?? '').replace(/[[\]]/g, ''));
    return inboxNotice(
      'proposalVote',
      { drep: `/dreps/${drepId}`, action: link },
      { vote: voteChoice(voteType), titled: title ? 'yes' : 'no', title },
    );
  }

  @Cron(CronExpression.EVERY_HOUR)
  private async notificationProcessAndPurge() {
    await this.processVoteNotifications();
    const oldNotifications =
      await this.notificationRepository.findOlderThan(90);
    if (oldNotifications.length > 0)
      await this.bulkDeleteNotifications(
        oldNotifications.map((notif) => notif.id?.toString()),
      );
  }
}
