import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import {
  GatewaySurveys,
  surveyKey,
  type GatewaySurvey,
} from 'src/action-surveys/gateway-surveys';
import { gatewayFailureReason } from 'src/governance/gateway-failure';
import {
  planActionOgRenders,
  type ActionObservation,
} from './governance-action-og.watch';
import { OgRenderEnqueuer } from './og-render.enqueuer';
import { SURVEY_OG_THROTTLE_MS } from './queue';

export const SURVEY_OG = 'survey';
export const SURVEY_OG_WATCH_INTERVAL_MS = 5 * 60_000;
/** A runaway listing stops here; there are far fewer open surveys. */
const MAX_OPEN_PAGES = 20;
/** Statuses whose responses can still change: sealed surveys take answers too. */
const LIVE_STATUSES = ['open', 'sealed'] as const;

/** The queue's id for a survey: `<tx hash>#<index>`, as the gateway keys it. */
const surveyOgId = (survey: Pick<GatewaySurvey, 'tx_hash' | 'survey_index'>) =>
  surveyKey(survey.tx_hash, survey.survey_index);

/**
 * What the survey image shows that can change: its status, whether the tally
 * is final, and how many responses arrived and were counted.
 */
export function surveyOgFingerprint(
  survey: Pick<
    GatewaySurvey,
    'status' | 'final' | 'answers_received' | 'answers_counted'
  >,
) {
  return JSON.stringify([
    survey.status ?? null,
    survey.final ?? null,
    survey.answers_received ?? null,
    survey.answers_counted ?? null,
  ]);
}

/** Cancelled, invalid, or closed with its final tally: the image is frozen. */
export const surveyTerminal = (
  survey: Pick<GatewaySurvey, 'status' | 'final'>,
) =>
  survey.status === 'cancelled' ||
  survey.status === 'invalid' ||
  (survey.status === 'closed' && survey.final === true);

/**
 * Queues a survey OG render (#797) when an open survey gets a new response or
 * changes state. The queue holds each render for 15 minutes and collapses
 * repeats, so a survey re-renders at most that often; a render whose figures
 * did not change is skipped by its content hash. A survey that leaves the
 * open list is followed until its final tally, then forgotten.
 */
@Injectable()
export class SurveyOgWatch {
  private readonly logger = new Logger(SurveyOgWatch.name);
  private seen: Map<string, string> | null = null;
  private running = false;

  constructor(
    private readonly surveys: GatewaySurveys,
    private readonly enqueuer: OgRenderEnqueuer,
  ) {}

  @Interval(SURVEY_OG_WATCH_INTERVAL_MS)
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const { changed, next } = planActionOgRenders(
        this.seen,
        await this.observe(),
      );
      this.seen = next;
      for (const id of changed)
        await this.enqueuer.changed(SURVEY_OG, id, SURVEY_OG_THROTTLE_MS);
      return changed;
    } catch (error) {
      this.logger.warn(
        `Survey OG watch skipped (${gatewayFailureReason(error)})`,
      );
      return [];
    } finally {
      this.running = false;
    }
  }

  /**
   * Surveys still taking responses (open, or sealed until they reveal), plus
   * watched ones that left those lists.
   */
  async observe(): Promise<Map<string, ActionObservation>> {
    const current = new Map<string, ActionObservation>();
    for (const status of LIVE_STATUSES) {
      const { rows } = await this.surveys.listAll(
        { status, order: 'newest' },
        MAX_OPEN_PAGES,
      );
      for (const survey of rows)
        current.set(surveyOgId(survey), {
          fingerprint: surveyOgFingerprint(survey),
          terminal: false,
        });
    }
    const left = [...(this.seen?.keys() ?? [])].filter(
      (id) => !current.has(id),
    );
    if (!left.length) return current;
    const refs = left.flatMap((id) => {
      const [txHash, index] = id.split('#');
      return txHash && index ? [{ txHash, index: Number(index) }] : [];
    });
    const details = await this.surveys.details(refs);
    for (const { txHash, index } of refs) {
      const survey = details.get(surveyKey(txHash, index));
      // Not in the gateway answer: forgotten; the sweep has its last image.
      if (!survey) continue;
      current.set(surveyOgId(survey), {
        fingerprint: surveyOgFingerprint(survey),
        terminal: surveyTerminal(survey),
      });
    }
    return current;
  }
}
