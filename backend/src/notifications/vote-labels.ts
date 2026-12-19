import { Inject, Injectable, Logger } from '@nestjs/common';
import { GatewayActions } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { readActionSummaries } from '../governance-actions/action-summaries';
import { DrepGatewayReads } from '../voter/drep-gateway-reads';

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
  read: () => Promise.resolve({ names: new Map(), titles: new Map() }),
};

/** How long a vote notice waits for names and titles before using IDs. */
export const LABEL_WAIT_MS = 5_000;

async function within<T>(
  read: Promise<Map<string, T>>,
  what: string,
  logger: Logger,
): Promise<Map<string, T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Map<string, T>>((resolve) => {
    timer = setTimeout(() => {
      logger.warn(`${what} took over ${LABEL_WAIT_MS} ms; using IDs`);
      resolve(new Map());
    }, LABEL_WAIT_MS);
  });
  try {
    return await Promise.race([
      read.catch((error: unknown) => {
        logger.warn(`${what} unavailable (${gatewayFailureReason(error)})`);
        return new Map<string, T>();
      }),
      late,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Reads DRep names and action titles from the gateway for vote notices. Names and
 * titles are decoration: a failed or slow read leaves them out, so a notice falls
 * back to IDs rather than being held. Never call this inside a notification
 * transaction.
 */
@Injectable()
export class VoteLabels implements VoteLabelReader {
  private readonly logger = new Logger(VoteLabels.name);

  constructor(
    @Inject(DrepGatewayReads)
    private readonly dreps: Pick<DrepGatewayReads, 'names'>,
    private readonly gateway: GatewayActions,
  ) {}

  async read(dreps: string[], actions: string[]): Promise<VoteLabelSet> {
    const [names, summaries] = await Promise.all([
      within(this.dreps.names(dreps), 'DRep names', this.logger),
      within(
        readActionSummaries(this.gateway, actions, null),
        'Action titles',
        this.logger,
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
