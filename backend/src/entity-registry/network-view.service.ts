import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CatalystProposalsService } from './catalyst-proposals.service';
import { EntityAwardsService, type AwardReads } from './entity-awards.service';
import { EntityFundsService } from './entity-funds.service';
import { awardedTotals } from './entity-totals';
import {
  networkView,
  type NetworkRecords,
  type NetworkTotals,
} from './network-view';
import type { NetworkView } from './network-view.contract';
import { NETWORK_RECORDS_SQL } from './network-view.sql';

/** Kept figures answer for this long before a request reads them again. */
const FIGURES_TTL_MS = 5 * 60_000;
/** Figures that miss a source are read again sooner. */
const INCOMPLETE_TTL_MS = 60_000;
/** Older figures still answer for this long, while the request that found them old reads them again. */
const FIGURES_KEEP_MS = 60 * 60_000;

type Entities = NetworkRecords['entities'];
type Figures = { awards: Map<string, AwardReads>; totals: NetworkTotals };

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'unknown error';

/** The network of funding sources, entities and people (#918). */
@Injectable()
export class NetworkViewService {
  private readonly logger = new Logger(NetworkViewService.name);
  /** `of` names the entities, so a merge or a new entity is never answered from older figures. */
  private kept: {
    of: string;
    at: number;
    ttl: number;
    figures: Figures;
  } | null = null;
  private reading: { of: string; figures: Promise<Figures> } | null = null;

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly entityAwards: EntityAwardsService,
    private readonly funds: EntityFundsService,
    private readonly catalyst: CatalystProposalsService,
  ) {}

  /** Only figures are kept. People are read each time, so that a removed one is gone at once. */
  async read(): Promise<NetworkView> {
    const [records] =
      await this.db.query<NetworkRecords[]>(NETWORK_RECORDS_SQL);
    const { awards, totals } = await this.figuresOf(records.entities);
    return networkView(records, awards, totals);
  }

  private async figuresOf(entities: Entities): Promise<Figures> {
    const of = entities.map(({ id, slug }) => `${id} ${slug}`).join();
    const kept = this.kept?.of === of ? this.kept : null;
    const age = kept ? Date.now() - kept.at : Infinity;
    if (kept && age < kept.ttl) return kept.figures;
    const figures = this.readShared(of, entities);
    if (age >= FIGURES_KEEP_MS) return figures;
    figures.catch((error: unknown) =>
      this.logger.warn(`The network keeps older figures: ${messageOf(error)}`),
    );
    return kept.figures;
  }

  /** Requests that arrive together share one read. */
  private readShared(of: string, entities: Entities): Promise<Figures> {
    if (this.reading?.of === of) return this.reading.figures;
    const figures = this.readFigures(of, entities).finally(() => {
      if (this.reading?.figures === figures) this.reading = null;
    });
    this.reading = { of, figures };
    return figures;
  }

  private async readFigures(of: string, entities: Entities): Promise<Figures> {
    const [awards, totals] = await Promise.all([
      this.entityAwards.ofMany(entities),
      this.totalsOf(entities).catch((error: unknown): NetworkTotals => {
        this.logger.warn(`The network has no totals: ${messageOf(error)}`);
        return null;
      }),
    ]);
    const complete =
      totals && [...awards.values()].every((a) => !a.unavailable.length);
    const figures = { awards, totals };
    this.kept = {
      of,
      at: Date.now(),
      ttl: complete ? FIGURES_TTL_MS : INCOMPLETE_TTL_MS,
      figures,
    };
    return figures;
  }

  /** The totals of the directory's cards. A funding source has none. */
  private async totalsOf(entities: Entities): Promise<NetworkTotals> {
    const [funds, catalyst] = await Promise.all([
      this.funds.read(entities.map(({ id }) => id)),
      this.catalyst.funding(entities.map(({ slug }) => slug)),
    ]);
    return new Map(
      entities.flatMap(({ id, slug }) => {
        const totals = awardedTotals(funds.get(id), catalyst.get(slug));
        return totals ? [[id, totals] as const] : [];
      }),
    );
  }
}
