import { Controller, NotFoundException } from '@nestjs/common';
import {
  type GatewaySurvey,
  GatewaySurveys,
  type SurveyDetail,
} from 'src/action-surveys/gateway-surveys';
import { SURVEY_VERSION } from 'src/action-surveys/surveys-read.contract';
import { canonicalActionId } from 'src/governance/action-id';
import { GatewayActions } from 'src/governance/gateway-actions';
import { GovernanceService } from 'src/governance/governance.service';
import { pageOf, type RouteAnswer, type RouteInput } from './contract';
import { SiteLinks } from './entity-readers';
import { Input, PublicRoute } from './public-route';
import { gatewayFreshness, unavailable } from './strict-gateway';
import { scaleOf, surveyResult } from './survey-result';
import {
  getSurvey,
  listSurveys,
  QUESTION_TYPES,
  ROLES,
} from './surveys.routes';

type Survey = RouteAnswer<typeof getSurvey>['data'];
type Summary = RouteAnswer<typeof listSurveys>['data'][number];

/** The gateway gives 100 a page. More surveys than this is a 503, never a short list. */
const MAX_PAGES = 20;
/** Anyone can name any epoch as the last one. A later one has no date. */
const LAST_DATED_EPOCH = 1_000_000;

const isListed = (survey: GatewaySurvey) =>
  survey.valid && survey.spec_version === SURVEY_VERSION;

@Controller()
export class PublicSurveysController {
  constructor(
    private readonly surveys: GatewaySurveys,
    private readonly actions: GatewayActions,
    private readonly governance: GovernanceService,
    private readonly links: SiteLinks,
  ) {}

  @PublicRoute(listSurveys)
  async list(
    @Input() input: RouteInput<typeof listSurveys>,
  ): Promise<RouteAnswer<typeof listSurveys>> {
    const [found, freshness] = await Promise.all([
      this.surveys.listAll(
        { order: 'newest', status: input.status },
        MAX_PAGES,
      ),
      this.freshness(),
    ]);
    const { rows, page } = pageOf(found.rows.filter(isListed), input);
    return { data: await this.summaries(rows), page, freshness };
  }

  @PublicRoute(getSurvey)
  async read(
    @Input() { id }: RouteInput<typeof getSurvey>,
  ): Promise<RouteAnswer<typeof getSurvey>> {
    const [tx, index = '0'] = id.split('#');
    if (Number(index) > 65_535) throw new NotFoundException('No such survey');
    const [{ data: survey }, freshness] = await Promise.all([
      this.surveys.detail(tx, Number(index)),
      this.freshness(),
    ]);
    if (!isListed(survey)) throw new NotFoundException('No such survey');
    const [[summary], result] = await Promise.all([
      this.summaries([survey]),
      this.result(survey),
    ]);
    return {
      data: {
        ...summary,
        questions: (survey.questions as SurveyDetail['questions']).map(
          (question) => {
            const type = QUESTION_TYPES[question.type_tag];
            if (!type) throw unavailable('Survey questions');
            return {
              index: question.question_index,
              type,
              required: question.required,
              prompt: question.prompt || null,
              options: question.options,
              ...scaleOf(question.spec),
            };
          },
        ),
        ...result,
      },
      freshness,
    };
  }

  private freshness() {
    return gatewayFreshness(this.actions, this.governance);
  }

  private async summaries(surveys: GatewaySurvey[]): Promise<Summary[]> {
    const bounds = await this.actions.epochBounds([
      ...new Set(
        surveys
          .flatMap(({ epoch, end_epoch }) => [epoch, end_epoch])
          .filter((epoch) => epoch <= LAST_DATED_EPOCH),
      ),
    ]);
    return surveys.map((survey) => {
      const { tx_hash, survey_index, status, epoch, end_epoch } = survey;
      // Both are optional only for surveys of an older version.
      if (!status || status === 'invalid' || survey.answers_received == null)
        throw unavailable('Survey status');
      return {
        id: `${tx_hash}#${survey_index}`,
        title: survey.title || null,
        description: survey.description || null,
        status,
        submitted: {
          epoch: epoch ?? null,
          date: bounds.get(epoch)?.start ?? null,
        },
        closes: {
          epoch: end_epoch,
          date: bounds.get(end_epoch)?.end ?? null,
        },
        roles: (survey.eligible_roles ?? []).flatMap((role) =>
          role in ROLES ? [ROLES[role]] : [],
        ),
        sealedAnswers: isSealed(survey),
        answersReceived: survey.answers_received,
        document: survey.content_anchor,
        governanceActionIds: survey.linked_actions
          .filter(({ valid }) => valid)
          .map((action) =>
            canonicalActionId(`${action.tx_hash}#${action.index}`),
          ),
        url: this.links.survey(tx_hash, survey_index),
      };
    });
  }

  /** Nothing is told before the end: neither running totals nor sealed answers. */
  private async result(
    survey: GatewaySurvey,
  ): Promise<Pick<Survey, 'resultState' | 'result'>> {
    if (survey.status === 'cancelled')
      return { resultState: 'none', result: null };
    if (survey.status === 'sealed')
      return { resultState: 'sealed', result: null };
    if (survey.status !== 'closed')
      return {
        resultState: isSealed(survey) ? 'sealed' : 'pending',
        result: null,
      };
    const { data: tally } = await this.surveys.tally(
      survey.tx_hash,
      survey.survey_index,
    );
    if (tally.phase !== 'final')
      return {
        resultState: tally.phase === 'sealed' ? 'sealed' : 'pending',
        result: null,
      };
    try {
      return { resultState: 'final', result: surveyResult(tally) };
    } catch (error) {
      throw unavailable('Survey result', error);
    }
  }
}

/** Submission mode 1 of CIP-179: encrypted until a later drand round. */
const isSealed = (survey: GatewaySurvey) => survey.submission_mode === 1;
