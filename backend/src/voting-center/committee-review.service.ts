import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { committeeHotKey } from '../auth/role-credential';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { canonicalActionId } from '../governance/action-id';
import { committeeReadNetwork } from '../governance/committee-epoch';
import {
  committeeInForce,
  loadGatewayCommittees,
  seatsHeldBy,
} from '../governance/committee-gateway';
import { GatewayActions } from '../governance/gateway-actions';
import { GatewayVotes } from '../governance/gateway-votes';
import { epochParameters } from '../governance/governance-tally-source';
import type { SnapshotNetwork } from '../governance/snapshot-network';
import { projectCommitteeReview } from './committee-review';
import type { CommitteeReview } from './committee-review.contract';

/** A name counts only when the registry holds exactly one for the member at that epoch. */
const MEMBER_NAMES_SQL = `SELECT cold_credential, min(name) AS name FROM committee_member_names
  WHERE network = $1 AND $2::integer BETWEEN start_epoch AND end_epoch
  AND cold_credential = ANY($3::text[])
  GROUP BY cold_credential HAVING count(*) = 1`;

@Injectable()
export class CommitteeReviewService {
  private readonly logger = new Logger(CommitteeReviewService.name);

  constructor(
    private readonly actions: GatewayActions,
    private readonly votes: GatewayVotes,
    private readonly chain: BlockfrostService,
    @InjectDataSource('default') private readonly db: DataSource,
  ) {}

  /** The committee at the tally's evaluation epoch with each seat's counted on-chain vote. */
  async read(ref: string, credential: string): Promise<CommitteeReview> {
    const network = committeeReadNetwork();
    if (!network)
      throw new ServiceUnavailableException('Committee unavailable');
    const action = (
      await this.actions.byIds([ref]).catch(() => {
        throw new ServiceUnavailableException('Governance action unavailable');
      })
    ).get(ref);
    if (!action) throw new NotFoundException('Governance action not found');
    const [tally, votes] = await Promise.all([
      this.votes.tally(action),
      this.votes.committeeVotes(action),
    ]).catch(() => {
      throw new ServiceUnavailableException('Committee votes unavailable');
    });
    const id = canonicalActionId(ref);
    if (
      votes.some(
        (v) =>
          v.voter_role !== 'constitutional_committee' ||
          v.proposal_id !== id ||
          v.proposal_tx_hash !== action.tx_hash ||
          v.proposal_cert_index !== action.cert_index,
      )
    )
      throw new ServiceUnavailableException('Committee votes unavailable');
    const epoch = tally.power_epoch;
    const [snapshots, parameters, ownCold] = await Promise.all([
      loadGatewayCommittees(this.chain, network, [epoch], []),
      epochParameters(this.chain, epoch),
      this.ownSeat(credential),
    ]);
    const snapshot = snapshots.get(epoch);
    if (!snapshot)
      throw new ServiceUnavailableException('Committee unavailable');
    const names = await this.names(
      network,
      epoch,
      snapshot.members.map((m) => m.coldCredential),
    );
    return projectCommitteeReview(
      snapshot,
      action.governance_type,
      parameters,
      ownCold,
      votes,
      names,
    );
  }

  /** The cold credential of the one live seat this hot credential holds now, or null. */
  private async ownSeat(credential: string): Promise<string | null> {
    const hot = committeeHotKey(credential);
    if (!hot) return null;
    const tip: unknown = await this.chain.getLatestEpoch().catch(() => null);
    const epoch =
      tip && typeof tip === 'object' && 'epoch' in tip ? tip.epoch : null;
    if (typeof epoch !== 'number' || !Number.isSafeInteger(epoch) || epoch < 0)
      return null;
    const committee = await committeeInForce(this.chain, epoch);
    if (!committee || !Array.isArray(committee.members)) return null;
    const seats = seatsHeldBy(committee, hot).filter(
      (seat) => seat.status === 'authorized' && seat.expiration_epoch >= epoch,
    );
    return seats.length === 1 ? seats[0].cold_id : null;
  }

  /** Names are optional: a registry failure leaves every member shown by credential. */
  private async names(
    network: SnapshotNetwork,
    epoch: number,
    colds: string[],
  ): Promise<Map<string, string>> {
    if (!colds.length) return new Map();
    try {
      const rows = await this.db.query<
        Array<{ cold_credential: string; name: string }>
      >(MEMBER_NAMES_SQL, [network, epoch, colds]);
      return new Map(rows.map((row) => [row.cold_credential, row.name]));
    } catch (error) {
      this.logger.warn(
        `Committee member names unavailable; showing credentials: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return new Map();
    }
  }
}
