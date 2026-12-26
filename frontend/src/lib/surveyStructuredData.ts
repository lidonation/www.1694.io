import { headerDestinations } from '@/components/layout/header.types';
import {
  surveyCloseDate,
  surveyQuestionText,
  surveyText,
} from '@/components/surveys/surveyPresentation';
import {
  canInterpretSurvey,
  type Survey,
  type SurveyPresentation,
} from '@/services/requests/surveyDetail';
import { publicOrigin } from './publicMetadata';
import type { GraphNode } from './webpageStructuredData';

/** One `@id` per survey, the same in every language. */
export const surveyNodeId = (
  survey: Pick<Survey, 'tx_hash' | 'survey_index'>,
) =>
  `${publicOrigin()}${headerDestinations.surveys}/${survey.tx_hash}/${survey.survey_index}#survey`;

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
  const cancelled =
    survey.cancellation !== null || survey.status === 'cancelled';
  return {
    '@type': 'CreativeWork',
    '@id': surveyNodeId(survey),
    name: title,
    description,
    // A cancelled survey ended before this date.
    expires: cancelled ? null : surveyCloseDate(survey)?.toISOString(),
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
