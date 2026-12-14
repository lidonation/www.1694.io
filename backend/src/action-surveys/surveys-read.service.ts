import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { bech32 } from 'bech32';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { gatewayDrepNames } from '../drep/gateway-drep-names';
import { committeeReadNetwork } from '../governance/committee-epoch';
import { ActionSurveysService } from './action-surveys.service';
import { GatewaySurveys, type GatewaySurvey } from './gateway-surveys';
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
const maxWeightedTallies = 2;
const unavailablePresentation = {
  status: 'unavailable',
  document: null,
} as const;

const platformName = '1694.io Voting Center';
const epochEnd = z.object({ end_time: count });
const epochWindow = epochEnd.extend({ start_time: count, epoch: count });
const knownName = z.array(z.object({ name: z.string().nullable() }));

@Injectable()
export class SurveysReadService {
  private weightedTallies = 0;
  private readonly failedPresentations = new Map<
    string,
    { until: number; result: SurveyPresentation }
  >();
  private readonly pendingPresentations = new Map<
    string,
    Promise<SurveyPresentation>
  >();

  constructor(
    private readonly surveys: GatewaySurveys,
    private readonly actionSurveys: ActionSurveysService,
    private readonly chain: BlockfrostService,
    private readonly db: DataSource,
  ) {}

  async list(query: SurveyListQuery) {
    const page = await this.surveys.list(query);
    const { owner } = this.actionSurveys.source();
    return {
      ...page,
      data: page.data.map((survey) => this.classify(survey, owner)),
    };
  }

  async detail(tx: string, index: number) {
    const item = await this.surveys.detail(tx, index);
    const survey = this.classify(item.data, this.actionSurveys.source().owner);
    const [closes_at, owner_name] = await Promise.all([
      this.closeEstimate(survey.end_epoch, item.epoch),
      survey.source === 'voting-center'
        ? platformName
        : this.ownerName(
            survey.owner_proven ? survey.owner : null,
            survey.epoch ?? item.epoch,
          ),
    ]);
    return { ...item, data: { ...survey, closes_at, owner_name } };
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
    const anchor = data.content_anchor;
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

  /** Unix seconds, using historical epoch boundaries and the current epoch duration for future epochs. */
  private async closeEstimate(end: number | null, snapshotEpoch: number) {
    if (end === null) return null;
    try {
      if (end <= snapshotEpoch)
        return epochEnd.parse(await this.chain.getEpoch(end)).end_time;
      const current = epochWindow.parse(await this.chain.getEpoch('latest'));
      if (end < current.epoch)
        return epochEnd.parse(await this.chain.getEpoch(end)).end_time;
      const duration = current.end_time - current.start_time;
      if (duration <= 0) throw new Error('Invalid epoch duration');
      return count.parse(current.end_time + (end - current.epoch) * duration);
    } catch {
      throw new ServiceUnavailableException(
        'Survey close estimate is unavailable',
      );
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
