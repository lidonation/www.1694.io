import { z } from 'zod';
import { surveyListQuery } from './surveys-read.contract';

export const govtoolSurveyId = z.string().regex(/^[1-9][0-9]{0,14}$/);
export const govtoolSurveyListQuery = surveyListQuery.pick({
  after: true,
  status: true,
  role: true,
  q: true,
  order: true,
  linked: true,
  mine: true,
});
export type GovtoolSurveyListQuery = z.infer<typeof govtoolSurveyListQuery>;

export type GovtoolSurveyRow = {
  source: 'govtool';
  proposalId: string;
  routeId: string;
  pollId: string;
  title: string | null;
  status: 'open' | 'closed';
  responses: number;
};

export interface SurveyProvider {
  list(query: GovtoolSurveyListQuery): Promise<{
    data: GovtoolSurveyRow[];
    next_cursor: string | null;
  }>;
  read(proposalId: string): Promise<GovtoolSurveyRow>;
  answer(row: GovtoolSurveyRow): string;
  tally(proposalId: string): Promise<{
    kind: 'registry';
    yes: number;
    no: number;
  }>;
}
