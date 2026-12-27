import { headerDestinations } from '@/components/layout/header.types';
import {
  answersSealed,
  surveyCancelled,
  surveyCloseDate,
  surveyQuestionText,
  surveyText,
} from '@/components/surveys/surveyPresentation';
import {
  canInterpretSurvey,
  type Survey,
  type SurveyPresentation,
} from '@/services/requests/surveyDetail';
import {
  surveyCsvHref,
  surveyCsvLicence,
} from '@/services/requests/getSurveyResponses';
import { publicOrigin } from './publicMetadata';
import type { GraphNode } from './webpageStructuredData';

type SurveyRef = Pick<Survey, 'tx_hash' | 'survey_index'>;

const surveyUrl = ({ tx_hash, survey_index }: SurveyRef) =>
  `${publicOrigin()}${headerDestinations.surveys}/${tx_hash}/${survey_index}`;

/** One `@id` per survey, the same in every language. */
export const surveyNodeId = (survey: SurveyRef) =>
  `${surveyUrl(survey)}#survey`;

/**
 * The survey a page is about, or null when we cannot interpret it. Options and
 * answers are never described: a poll has no correct answer.
 */
export function surveySubject(
  survey: Survey,
  presentation: SurveyPresentation,
): GraphNode | null {
  if (!canInterpretSurvey(survey)) return null;
  const { title, description } = surveyText(survey, presentation);
  return {
    '@type': 'CreativeWork',
    '@id': surveyNodeId(survey),
    name: title,
    description,
    // A cancelled survey ended before this date.
    expires: surveyCancelled(survey)
      ? null
      : surveyCloseDate(survey)?.toISOString(),
    hasPart: survey.questions.flatMap((question) => {
      const { prompt: name } = surveyQuestionText(
        survey,
        presentation,
        question,
      );
      return name
        ? [
            {
              '@type': 'Question',
              // The number the page shows before the prompt.
              position: question.question_index + 1,
              name,
            },
          ]
        : [];
    }),
  };
}

/**
 * The CSV files the page offers, or null when it has no readable answers or no
 * title to name them after. `text` gives the name and the description in the
 * page's language.
 */
export function surveyDataset(
  survey: Survey,
  presentation: SurveyPresentation,
  text: (title: string) => { name: string; description: string },
): GraphNode | null {
  if (!canInterpretSurvey(survey) || answersSealed(survey)) return null;
  const { title } = surveyText(survey, presentation);
  if (!title) return null;
  const { tx_hash, survey_index } = survey;
  const files = [surveyCsvHref(tx_hash, survey_index, 'responses')];
  // The page shows no results for a cancelled survey, so it offers no tally.
  // The plain count, because the API refuses one by stake it cannot read.
  if (!surveyCancelled(survey))
    files.push(surveyCsvHref(tx_hash, survey_index, 'tally'));
  return {
    '@type': 'Dataset',
    '@id': `${surveyUrl(survey)}#dataset`,
    ...text(title),
    license: surveyCsvLicence,
    isBasedOn: { '@id': surveyNodeId(survey) },
    distribution: files.map((contentUrl) => ({
      '@type': 'DataDownload',
      encodingFormat: 'text/csv',
      contentUrl,
    })),
  };
}
