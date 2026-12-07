import { loadGovernanceTallies } from 'src/governance/governance-tally-source';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  GatewayActions,
  actionRef,
  mapBounded,
  type GatewayAction,
} from 'src/governance/gateway-actions';
import { anchorText } from 'src/governance-actions/action-text';
import { resolveActionId } from './proposal-votes.service';

/** Indexed governance action reference: `<tx hash>#<index>`. */
export const ACTION_REFERENCE = /^([a-f0-9]{64})#(\d+)$/;

const SEARCH_LIMIT = 20;
const date = (raw: string | null | undefined) =>
  raw && Number.isFinite(new Date(raw).getTime())
    ? new Date(raw).toISOString()
    : null;

@Injectable()
export class ProposalsService {
  constructor(
    @InjectDataSource('default')
    private readonly dataSource: DataSource,
    private readonly blockfrostService: BlockfrostService,
    private readonly gateway: GatewayActions,
  ) {}

  /** Actions whose id, transaction, type or trusted title contains `query`, newest first. */
  async getProposalByQuery(query: string) {
    const needle = query.toLowerCase();
    const { actions, updatedAt } = await this.gateway.snapshot();
    // Only titles already known are searched, so a search never fans out to the gateway.
    const matches = await mapBounded(actions, async (action) => {
      const title = anchorText(await this.gateway.knownAnchor(action), 'title');
      return [
        action.id,
        action.tx_hash,
        action.governance_type,
        title ?? '',
      ].some((text) => text.toLowerCase().includes(needle))
        ? { action, title }
        : null;
    });
    const found = matches
      .filter((m): m is { action: GatewayAction; title: string | null } => !!m)
      .sort(
        (a, b) =>
          (date(b.action.submitted_at) ?? '').localeCompare(
            date(a.action.submitted_at) ?? '',
          ) || a.action.id.localeCompare(b.action.id),
      )
      .slice(0, SEARCH_LIMIT);
    return mapBounded(found, async ({ action, title }) => ({
      ...(await this.serializeProposal(action, updatedAt)),
      // The few returned results may read a title the search could not see yet.
      title: title ?? anchorText(await this.gateway.anchor(action), 'title'),
    }));
  }

  async getProposalById(id: string) {
    let ref: string;
    try {
      ref = resolveActionId(id);
    } catch (error) {
      if (error instanceof BadRequestException)
        throw new NotFoundException(`Proposal ${id} not found`);
      throw error;
    }
    const action = await this.gateway.find(ref);
    if (!action) throw new NotFoundException(`Proposal ${id} not found`);

    const treasury = action.governance_type === 'treasury_withdrawals';
    const epochs = [
      action.ratified_epoch,
      action.enacted_epoch,
      action.expired_epoch,
      action.dropped_epoch,
      action.expiration,
    ].filter((e): e is number => e !== null);
    const [snapshot, anchor, withdrawals, bounds, tallies, base] =
      await Promise.all([
        this.gateway.snapshot(),
        this.gateway.anchor(action),
        treasury ? this.gateway.withdrawals(action) : Promise.resolve([]),
        this.gateway.epochBounds(epochs),
        loadGovernanceTallies(this.dataSource, this.blockfrostService, [
          action.id,
        ]),
        this.serializeProposal(action),
      ]);
    const tally = tallies.get(action.id);
    const point = (epoch: number | null, end = false) => ({
      epoch,
      date:
        epoch === null
          ? null
          : (bounds.get(epoch)?.[end ? 'end' : 'start'] ?? null),
    });
    const terminal = [
      ['enacted', action.enacted_epoch],
      ['ratified', action.ratified_epoch],
      ['expired', action.expired_epoch],
      ['dropped', action.dropped_epoch],
    ] as const;
    const reached = terminal.find(([, epoch]) => epoch !== null);
    let status: string = reached?.[0] ?? 'unknown';
    if (!reached && tally?.tallyState === 'open') status = 'voting';
    const withdrawalTotal = treasury
      ? withdrawals
          .reduce((sum, w) => sum + BigInt(w.amountLovelace), 0n)
          .toString()
      : null;
    const endEpoch =
      action.enacted_epoch ??
      action.ratified_epoch ??
      action.expired_epoch ??
      action.dropped_epoch;
    let meaning = 'No enactment recorded.';
    if (action.governance_type === 'info_action')
      meaning = 'An info action is not enacted. The vote is a signal.';
    else if (action.enacted_epoch !== null) {
      meaning = `Enacted in epoch ${action.enacted_epoch}`;
      if (withdrawalTotal !== null)
        meaning += ` · ${withdrawalTotal} lovelace withdrawn`;
    }

    return {
      ...base,
      updatedAt: snapshot.updatedAt,
      actionRef: actionRef(action),
      readAt: snapshot.updatedAt,
      title: anchorText(anchor, 'title'),
      status,
      meaning,
      submissionEpoch: action.submitted_epoch,
      withdrawalTotalLovelace: withdrawalTotal,
      withdrawals,
      withdrawalsAvailability: 'measured',
      lifecycle: {
        submission: {
          epoch: action.submitted_epoch,
          date: date(action.submitted_at),
        },
        ratification: point(action.ratified_epoch),
        enactment: point(action.enacted_epoch),
        end:
          endEpoch !== null ? point(endEpoch) : point(action.expiration, true),
      },
      metadata: action.anchor_url
        ? {
            url: action.anchor_url,
            hash: action.anchor_hash,
            body: anchor.state === 'match' ? anchor.document : null,
            state: anchor.state,
          }
        : null,
      votes: tally?.voteCounts ?? {},
      ...tally,
    };
  }

  private async serializeProposal(action: GatewayAction, readAt?: string) {
    return {
      id: action.id,
      txHash: action.tx_hash,
      certIndex: action.cert_index,
      governanceType: action.governance_type,
      governanceDescription: await this.gateway.description(action),
      depositLovelace: action.deposit,
      returnStakeAddress: action.return_address,
      ratifiedEpoch: action.ratified_epoch,
      enactedEpoch: action.enacted_epoch,
      droppedEpoch: action.dropped_epoch,
      expiredEpoch: action.expired_epoch,
      expirationEpoch: action.expiration,
      blockTime: date(action.submitted_at),
      createdAt: date(action.submitted_at),
      updatedAt: readAt ?? null,
    };
  }
}
