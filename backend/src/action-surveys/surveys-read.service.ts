import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { bech32 } from 'bech32';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { gatewayDrepNames } from '../drep/gateway-drep-names';
import { GatewayActions, mapBounded } from '../governance/gateway-actions';
import { readActionSummaries } from '../governance-actions/action-summaries';
import { committeeReadNetwork } from '../governance/committee-epoch';
import { ActionSurveysService } from './action-surveys.service';
import {
  GatewaySurveys,
  type GatewayListQuery,
  type GatewaySurvey,
} from './gateway-surveys';
import {
  count,
  credentialHash,
  SURVEY_VERSION,
  type SurveyListQuery,
  type SurveyOrigin,
  type SurveyPresentation,
  type SurveyWeightMeasure,
} from './surveys-read.contract';
import { weightSurveyTally } from './survey-weighted-tally';

const failedPresentationTtlMs = 5_000;
const maxFailedPresentations = 256;
const maxPresentationFetches = 8;
/** Naming leaves document slots free for the survey a visitor is opening. */
const maxNameFetches = maxPresentationFetches / 2;
const maxWeightedTallies = 2;
/** The longest a list waits on platform documents to name their actions. */
const platformNameDeadlineMs = 3_000;
const namedAction = z.object({
  governanceActionId: z.string().regex(/^[0-9a-f]{64}#\d{1,5}$/),
});
/** A linked-only list reads every matching survey; this bounds that walk. */
const maxLinkedPages = 10;
/** How long close estimates share one read of the current epoch. */
const epochCacheMs = 60_000;
const unavailablePresentation = {
  status: 'unavailable',
  document: null,
} as const;

const platformName = '1694.io Voting Center';
const pollTitle = (action: string) =>
  `Stakeholders view on gov action [${action}]`;
/** The action a platform survey serves, and its name once that is read. */
type NamedAction = { action_ref?: string; action_title?: string };
const epochEnd = z.object({ end_time: count });
const epochWindow = epochEnd.extend({ start_time: count, epoch: count });
const knownName = z.array(z.object({ name: z.string().nullable() }));

@Injectable()
export class SurveysReadService {
  private weightedTallies = 0;
  /** The current epoch for close estimates, shared for a minute. */
  private epochNow?: {
    until: number;
    value: Promise<z.infer<typeof epochWindow>>;
  };
  private readonly failedPresentations = new Map<
    string,
    { until: number; result: SurveyPresentation }
  >();
  private readonly pendingPresentations = new Map<
    string,
    Promise<SurveyPresentation>
  >();

  /** An action's name is pinned by its anchor hash, so one read is enough. */
  private readonly actionNames = new Map<string, string>();

  constructor(
    private readonly surveys: GatewaySurveys,
    private readonly actions: GatewayActions,
    private readonly actionSurveys: ActionSurveysService,
    private readonly chain: BlockfrostService,
    private readonly db: DataSource,
  ) {}

  /**
   * One page of the list. `mine` is every key of the browser's verified roles;
   * the source and linked filters, which the gateway lacks, are resolved here.
   */
  async list(
    { source, linked, mine: _mine, ...query }: SurveyListQuery,
    mine?: readonly string[],
  ) {
    const { owner: platform } = this.actionSurveys.source();
    let owners: string[] | undefined = mine
      ? [...mine]
      : query.owner === undefined
        ? undefined
        : [query.owner].flat();
    if (source === 'voting-center')
      owners = (owners ?? [platform]).filter(
        (owner): owner is string => owner !== null && owner === platform,
      );
    if (owners?.length === 0)
      return {
        data: [],
        next_cursor: null,
        slot: null,
        epoch: null,
        freshness: null,
      };
    const filters = { ...query, ...(owners && { owner: owners }) };
    const [page, closesAt] = await Promise.all([
      linked ? this.linkedPage(filters) : this.surveys.list(filters),
      this.closeClock(),
    ]);
    const data = await this.nameActions(
      page.data.map((survey) => ({
        ...this.classify(survey, platform),
        closes_at: closesAt(survey.end_epoch),
      })),
    );
    return { ...page, data };
  }

  private currentEpoch() {
    if (this.epochNow && Date.now() < this.epochNow.until)
      return this.epochNow.value;
    const entry = {
      until: Infinity,
      value: this.chain
        .getEpoch('latest')
        .then((epoch) => epochWindow.parse(epoch)),
    };
    this.epochNow = entry;
    entry.value.then(
      () => {
        entry.until = Date.now() + epochCacheMs;
      },
      () => {
        if (this.epochNow === entry) this.epochNow = undefined;
      },
    );
    return entry.value;
  }

  /** Every matching survey with a valid action link, as one page. */
  private async linkedPage({ after, ...query }: GatewayListQuery) {
    if (after)
      throw new BadRequestException('Survey cursor is invalid for this read');
    const { rows, slot, epoch, current } = await this.surveys.listAll(
      query,
      maxLinkedPages,
    );
    return {
      data: rows.filter((survey) => survey.linked_actions.some((l) => l.valid)),
      next_cursor: null,
      slot,
      epoch,
      freshness: current ? ('current' as const) : ('stale' as const),
    };
  }

  /**
   * Unix seconds at the end of an epoch, from one read of the current epoch
   * and its length. A failed read leaves every row without an estimate
   * instead of failing the list.
   */
  private async closeClock(): Promise<(end: number | null) => number | null> {
    try {
      const now = await this.currentEpoch();
      const duration = now.end_time - now.start_time;
      if (duration <= 0) return () => null;
      return (end) =>
        end === null
          ? null
          : Math.max(0, now.start_time + (end + 1 - now.epoch) * duration);
    } catch {
      return () => null;
    }
  }

  async detail(tx: string, index: number) {
    const item = await this.surveys.detail(tx, index);
    const survey = this.classify(item.data, this.actionSurveys.source().owner);
    const [[named], closes_at, owner_name] = await Promise.all([
      this.nameActions([survey]),
      this.closeEstimate(survey.end_epoch, item.epoch),
      survey.source === 'voting-center'
        ? platformName
        : this.ownerName(
            survey.owner_proven ? survey.owner : null,
            survey.epoch ?? item.epoch,
          ),
    ]);
    return { ...item, data: { ...named, closes_at, owner_name } };
  }

  async tally(tx: string, index: number, measure?: SurveyWeightMeasure) {
    const item = await this.surveys.detail(tx, index);
    if (item.data.spec_version !== SURVEY_VERSION)
      return {
        data: null,
        status: 'unsupported' as const,
        slot: item.slot,
        epoch: item.epoch,
        freshness: item.freshness,
      };
    const tally = await this.surveys.tally(tx, index);
    if (!measure) return tally;
    if (this.weightedTallies >= maxWeightedTallies)
      throw new ServiceUnavailableException('Survey weighting is busy');
    this.weightedTallies++;
    try {
      return await weightSurveyTally(
        this.surveys,
        this.chain.readGatewayGovernance.bind(this.chain),
        item,
        tally,
        measure,
      );
    } finally {
      this.weightedTallies--;
    }
  }

  async presentation(tx: string, index: number) {
    const { data } = await this.surveys.detail(tx, index);
    if (data.spec_version !== SURVEY_VERSION || !data.content_anchor)
      return unavailablePresentation;
    return this.readDocument(data.content_anchor);
  }

  private async readDocument(
    anchor: NonNullable<GatewaySurvey['content_anchor']>,
  ): Promise<SurveyPresentation> {
    const key = `${anchor.hash}:${anchor.url}`;
    const pending = this.pendingPresentations.get(key);
    if (pending !== undefined) return pending;
    const failed = this.failedPresentations.get(key);
    if (failed && failed.until > Date.now()) return failed.result;
    if (this.pendingPresentations.size >= maxPresentationFetches)
      return unavailablePresentation;

    // GatewaySurveys uses MetadataFetcher: only public HTTPS (or the configured
    // IPFS gateway), DNS-pinned on each hop, with response and deadline caps.
    const read = this.surveys
      .presentation(anchor)
      .then((result) => {
        this.failedPresentations.delete(key);
        if (result.status !== 'verified') {
          const oldest = this.failedPresentations.keys().next();
          if (
            this.failedPresentations.size >= maxFailedPresentations &&
            !oldest.done
          )
            this.failedPresentations.delete(oldest.value);
          this.failedPresentations.set(key, {
            result,
            until: Date.now() + failedPresentationTtlMs,
          });
        }
        return result;
      })
      .finally(() => {
        this.pendingPresentations.delete(key);
      });
    this.pendingPresentations.set(key, read);
    return read;
  }

  /**
   * A platform survey's text lives in its content document, so it has no title
   * on chain and no action link. Both come from the action the document names;
   * the action's ID stands in for a name that cannot be read in time.
   * A document not read in time leaves its row as the gateway gave it.
   */
  private async nameActions<T extends GatewaySurvey & { source: SurveyOrigin }>(
    rows: T[],
  ): Promise<(T & NamedAction)[]> {
    const named: (T & NamedAction)[] = [...rows];
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, platformNameDeadlineMs);
    });
    const platform = rows.flatMap((row, i) =>
      row.source === 'voting-center' && row.content_anchor
        ? [{ i, row, anchor: row.content_anchor }]
        : [],
    );
    const reads = mapBounded(
      platform,
      async ({ i, row, anchor }) => {
        const { document } = await this.readDocument(anchor);
        const parsed = namedAction.safeParse(document);
        if (!parsed.success) return;
        const ref = parsed.data.governanceActionId;
        named[i] = { ...row, title: pollTitle(ref), action_ref: ref };
        const name = await this.actionName(ref);
        if (name)
          named[i] = {
            ...named[i],
            title: pollTitle(name),
            action_title: name,
          };
      },
      maxNameFetches,
    );
    await Promise.race([reads, deadline]);
    clearTimeout(timer);
    return [...named];
  }

  private async actionName(ref: string): Promise<string | null> {
    const known = this.actionNames.get(ref);
    if (known) return known;
    try {
      const summaries = await readActionSummaries(this.actions, [ref], null);
      const name = summaries.get(ref)?.title?.trim();
      if (!name) return null;
      this.actionNames.set(ref, name);
      return name;
    } catch {
      return null;
    }
  }

  private classify<T extends GatewaySurvey>(
    survey: T,
    platform: string | null,
  ) {
    const source: SurveyOrigin =
      platform &&
      survey.owner_proven &&
      survey.owner?.kind === 0 &&
      survey.owner.hash === platform
        ? 'voting-center'
        : 'cip179';
    return {
      ...survey,
      source,
      status:
        survey.spec_version === SURVEY_VERSION
          ? survey.status
          : ('unsupported' as const),
    };
  }

  /**
   * Unix seconds at the end of an epoch: the recorded end for a past epoch,
   * the current epoch's length for a later one. A failed read leaves the
   * survey without an estimate instead of failing it.
   */
  private async closeEstimate(end: number | null, snapshotEpoch: number) {
    if (end === null) return null;
    try {
      if (end <= snapshotEpoch)
        return epochEnd.parse(await this.chain.getEpoch(end)).end_time;
      const current = await this.currentEpoch();
      if (end < current.epoch)
        return epochEnd.parse(await this.chain.getEpoch(end)).end_time;
      const duration = current.end_time - current.start_time;
      if (duration <= 0) return null;
      return count.parse(current.end_time + (end - current.epoch) * duration);
    } catch {
      return null;
    }
  }

  private async ownerName(owner: GatewaySurvey['owner'], epoch: number) {
    if (
      !owner ||
      (owner.kind !== 0 && owner.kind !== 1) ||
      !credentialHash.safeParse(owner.hash).success
    )
      return null;
    const key = Buffer.from(owner.hash, 'hex');
    const id = (prefix: string, header?: number) =>
      bech32.encode(
        prefix,
        bech32.toWords(
          header === undefined
            ? key
            : Buffer.concat([Buffer.from([header]), key]),
        ),
      );
    const network = committeeReadNetwork();
    try {
      const rows: unknown = await this.db.query(
        `SELECT COALESCE(NULLIF(name, ''), NULLIF(ticker, '')) AS name
           FROM governance_pool_metadata WHERE pool_id = $1 AND $2 = 0
         UNION ALL
         SELECT min(name) AS name FROM committee_member_names
           WHERE network = $3 AND cold_credential = $4 AND $5 BETWEEN start_epoch AND end_epoch
           HAVING count(*) = 1`,
        [
          id('pool'),
          owner.kind,
          network ?? null,
          id('cc_cold', 0x12 + owner.kind),
          epoch,
        ],
      );
      const drep = id('drep', 0x22 + owner.kind);
      const published = (await gatewayDrepNames(this.chain, [drep])).get(drep);
      const names = new Set(
        [...knownName.parse(rows).map(({ name }) => name), published].filter(
          Boolean,
        ),
      );
      // An owner credential has no role discriminator. Do not guess on conflicting labels.
      return names.size === 1 ? ([...names][0] ?? null) : null;
    } catch {
      return null;
    }
  }
}
