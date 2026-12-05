import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AppProposalAdapter } from './app-proposal.adapter';
import { DbsyncGovernanceAdapter } from './dbsync-governance.adapter';
import {
  ChainProposalReader,
  CurrentProposalReader,
  GOVERNANCE_READ_OPTIONS,
  GovernanceReadOptions,
  GovernanceSourceUnavailable,
  ProposalDetail,
  ProposalSummary,
  VoteCounts,
} from './governance-read.contract';

@Injectable()
export class ProposalsService {
  private readonly logger = new Logger(ProposalsService.name);
  private comparing = false;
  private readonly compareAfter = { list: 0, detail: 0 };
  private lastFallbackLog = 0;

  constructor(
    @Inject(AppProposalAdapter) private readonly current: CurrentProposalReader,
    @Inject(DbsyncGovernanceAdapter)
    private readonly dbsync: ChainProposalReader,
    @Inject(GOVERNANCE_READ_OPTIONS)
    private readonly options: GovernanceReadOptions,
  ) {}

  async getProposalByQuery(query: string): Promise<ProposalSummary[]> {
    if (this.options.mode !== 'dbsync') {
      const current = await this.current.search(query);
      this.compare('list', async () => {
        const chain = await this.dbsync.search(query, current);
        const byId = new Map(current.map((row) => [row.id, row]));
        return `orderMatch=${chain.map((x) => x.id).join(',') === current.map((x) => x.id).join(',')} fieldsMatch=${chain.every((row) => sameFacts(row, byId.get(row.id)))}`;
      });
      return current;
    }

    let candidates: ProposalSummary[] | undefined;
    try {
      if (query !== '') candidates = await this.current.search(query);
      const chain = await this.dbsync.search(query, candidates ?? []);
      const app =
        candidates ??
        (await this.current.summaries(chain.map((row) => row.id)));
      const byId = new Map(app.map((row) => [row.id, row]));
      return chain.map((row) => enrich(row, byId.get(row.id)));
    } catch (error) {
      this.fallback('list', error);
      return candidates ?? this.current.search(query);
    }
  }

  async getProposalById(id: string): Promise<ProposalDetail> {
    const current = await this.current.detail(id);
    if (this.options.mode === 'dbsync') {
      try {
        const chain = await this.dbsync.detail(id, this.options.voteCounts);
        if (chain) {
          return {
            ...enrich(chain, current ?? undefined),
            metadata: current?.metadata ?? null,
            votes: this.options.voteCounts
              ? chain.votes
              : (current?.votes ?? {}),
          };
        }
        throw new NotFoundException(`Proposal ${id} not found`);
      } catch (error) {
        this.fallback('detail', error);
      }
    } else {
      this.compare('detail', async () => {
        const chain = await this.dbsync.detail(id, true);
        const fieldsMatch =
          chain && current ? sameFacts(chain, current) : chain === current;
        const votesMatch =
          chain && current
            ? sameCounts(chain.votes, current.votes)
            : chain === current;
        return `presenceMatch=${Boolean(chain) === Boolean(current)} fieldsMatch=${fieldsMatch} votesMatch=${votesMatch}`;
      });
    }
    if (!current) throw new NotFoundException(`Proposal ${id} not found`);
    return current;
  }

  private compare(operation: 'list' | 'detail', read: () => Promise<string>) {
    const start = Date.now();
    if (
      this.options.mode !== 'compare' ||
      this.comparing ||
      start < this.compareAfter[operation]
    )
      return;
    this.comparing = true;
    this.compareAfter[operation] = start + 5_000;
    void read()
      .then((result) =>
        this.logger.log(
          `db-sync comparison ${operation} ms=${Date.now() - start} ${result}`,
        ),
      )
      .catch((error: unknown) => {
        const reason =
          error instanceof GovernanceSourceUnavailable
            ? error.reason
            : 'unexpected';
        this.logger.warn(
          `db-sync comparison ${operation} unavailable=${reason}`,
        );
      })
      .finally(() => {
        this.comparing = false;
      });
  }

  private fallback(operation: 'list' | 'detail', error: unknown) {
    if (!(error instanceof GovernanceSourceUnavailable)) throw error;
    if (Date.now() - this.lastFallbackLog >= 60_000) {
      this.lastFallbackLog = Date.now();
      this.logger.warn(`db-sync fallback ${operation} reason=${error.reason}`);
    }
  }
}

function enrich<T extends ProposalSummary>(
  chain: T,
  current?: ProposalSummary,
): T {
  return current
    ? { ...chain, createdAt: current.createdAt, updatedAt: current.updatedAt }
    : chain;
}

function sameFacts(chain: ProposalSummary, app?: ProposalSummary): boolean {
  return Boolean(
    app &&
      chain.txHash === app.txHash &&
      chain.certIndex === app.certIndex &&
      chain.governanceType === app.governanceType &&
      chain.depositLovelace === app.depositLovelace &&
      chain.returnStakeAddress === app.returnStakeAddress &&
      chain.ratifiedEpoch === app.ratifiedEpoch &&
      chain.enactedEpoch === app.enactedEpoch &&
      chain.droppedEpoch === app.droppedEpoch &&
      chain.expiredEpoch === app.expiredEpoch &&
      chain.expirationEpoch === app.expirationEpoch,
  );
}

function sameCounts(a: VoteCounts, b: VoteCounts): boolean {
  for (const [role, votes] of Object.entries(a)) {
    for (const [vote, count] of Object.entries(votes)) {
      if (b[role]?.[vote] !== count) return false;
    }
  }
  return Object.entries(b).every(([role, votes]) =>
    Object.keys(votes).every((vote) => a[role]?.[vote] === votes[vote]),
  );
}
