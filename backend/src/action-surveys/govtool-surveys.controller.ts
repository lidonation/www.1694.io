import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../common/validation';
import {
  govtoolSurveyId,
  govtoolSurveyListQuery,
  type GovtoolSurveyListQuery,
} from './govtool-survey.contract';
import { GovtoolSurveyProvider } from './govtool-survey-provider';

const id = new ZodValidationPipe(govtoolSurveyId);

@Controller('surveys/govtool')
export class GovtoolSurveysController {
  constructor(private readonly provider: GovtoolSurveyProvider) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @Query(new ZodValidationPipe(govtoolSurveyListQuery))
    query: GovtoolSurveyListQuery,
  ) {
    return this.provider.list(query);
  }

  @Get('proposals/:proposalId')
  @Header('Cache-Control', 'no-store')
  async read(@Param('proposalId', id) proposalId: string) {
    const row = await this.provider.read(proposalId);
    return { ...row, answerPath: this.provider.answer(row) };
  }

  @Get('proposals/:proposalId/tally')
  @Header('Cache-Control', 'no-store')
  tally(@Param('proposalId', id) proposalId: string) {
    return this.provider.tally(proposalId);
  }
}
