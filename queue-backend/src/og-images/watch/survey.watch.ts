import { SURVEY_OG_THROTTLE_MS } from '../queue';
import {
  backendSurveyReader,
  parseSurveyOgId,
  surveyOgId,
  type SurveyProgress,
  type SurveyReader,
} from '../types/survey';
import { readEach, type OgObservation, type OgWatch } from './og-watch';

/** What the image shows that can change: the status and how many responses arrived and counted. */
export const surveyPrint = (survey: SurveyProgress) =>
  JSON.stringify([
    survey.status ?? null,
    survey.final ?? null,
    survey.answers_received ?? null,
    survey.answers_counted ?? null,
  ]);

/** Cancelled, invalid, or closed with its final tally: the image never changes again. */
export const surveyFinal = ({ status, final }: SurveyProgress) =>
  status === 'cancelled' ||
  status === 'invalid' ||
  (status === 'closed' && final === true);

/**
 * Surveys (#797): every survey still taking or counting responses, plus
 * watched ones that left that list, until their tally is final.
 */
export const surveyWatch = (
  reader: Pick<SurveyReader, 'live' | 'progress'> = backendSurveyReader(),
): OgWatch => ({
  type: 'survey',
  throttleMs: SURVEY_OG_THROTTLE_MS,
  async observe(previous) {
    const current = new Map<string, OgObservation>();
    for (const survey of await reader.live())
      current.set(surveyOgId(survey.tx_hash, survey.survey_index), {
        print: surveyPrint(survey),
      });
    const left = [...previous.keys()].filter((id) => !current.has(id));
    const { records, unread } = await readEach(left, async (id) => {
      const ref = parseSurveyOgId(id);
      return ref && reader.progress(ref.tx, ref.index);
    });
    for (const [id, survey] of records) {
      // Gone from the chain, e.g. a rollback: nothing left to draw.
      if (!survey) continue;
      current.set(id, {
        print: surveyPrint(survey),
        final: surveyFinal(survey),
      });
    }
    return { current, unread };
  },
});
