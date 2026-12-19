import { Injectable, Logger } from '@nestjs/common';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayActions } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { gatewayDrepNames } from '../drep/gateway-drep-names';
import { readActionSummaries } from '../governance-actions/action-summaries';

/** What a vote notice names: DRep names and action titles, keyed by DRep ID and `<tx>#<index>`. */
export type VoteLabelSet = {
  names: Map<string, string | null>;
  titles: Map<string, string | null>;
};

export interface VoteLabelReader {
  read(dreps: string[], actions: string[]): Promise<VoteLabelSet>;
}

/** Without a reader, notices name DReps and actions by ID. */
export const noVoteLabels: VoteLabelReader = {
  read: async () => ({ names: new Map(), titles: new Map() }),
};

/**
 * Reads DRep names and action titles from the gateway for vote notices. Names and
 * titles are decoration: a failed read leaves them out, so a notice falls back to
 * IDs rather than being held. Never call this inside a notification transaction.
 */
@Injectable()
export class VoteLabels implements VoteLabelReader {
  private readonly logger = new Logger(VoteLabels.name);

  constructor(
    private readonly chain: BlockfrostService,
    private readonly gateway: GatewayActions,
  ) {}

  async read(dreps: string[], actions: string[]): Promise<VoteLabelSet> {
    const [names, summaries] = await Promise.all([
      gatewayDrepNames(this.chain, dreps).catch((error: unknown) => {
        this.logger.warn(
          `DRep names unavailable (${gatewayFailureReason(error)})`,
        );
        return new Map<string, string | null>();
      }),
      readActionSummaries(this.gateway, actions, null).catch(
        (error: unknown) => {
          this.logger.warn(
            `Action titles unavailable (${gatewayFailureReason(error)})`,
          );
          return new Map<string, { title: string | null }>();
        },
      ),
    ]);
    return {
      names,
      titles: new Map(
        [...summaries].map(([ref, summary]) => [ref, summary.title]),
      ),
    };
  }
}
