import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/validation';
import { GatewaySurveys } from './gateway-surveys';
import {
  surveyIndex,
  surveyListQuery,
  surveyPageQuery,
  surveyResponsesQuery,
  surveyTallyQuery,
  surveyTx,
  type SurveyListQuery,
  type SurveyPageQuery,
  type SurveyResponsesQuery,
  type SurveyTallyQuery,
} from './surveys-read.contract';
import { SurveysReadService } from './surveys-read.service';

const reference = z.object({ tx: surveyTx, index: surveyIndex });
type Reference = z.infer<typeof reference>;
const surveyRef = new ZodValidationPipe(reference);
const pageQuery = new ZodValidationPipe(surveyPageQuery);

/** These reads expose public ledger records, like the Voting Center survey read. */
@Controller('surveys')
export class SurveysReadController {
  constructor(
    private readonly read: SurveysReadService,
    private readonly gateway: GatewaySurveys,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query(new ZodValidationPipe(surveyListQuery)) query: SurveyListQuery) {
    return this.read.list(query);
  }

  @Get('unreadable')
  @Header('Cache-Control', 'no-store')
  unreadable(@Query(pageQuery) query: SurveyPageQuery) {
    return this.gateway.unreadable(query);
  }

  @Get(':tx/:index')
  @Header('Cache-Control', 'no-store')
  detail(@Param(surveyRef) { tx, index }: Reference) {
    return this.read.detail(tx, index);
  }

  @Get(':tx/:index/responses')
  @Header('Cache-Control', 'no-store')
  responses(
    @Param(surveyRef) { tx, index }: Reference,
    @Query(new ZodValidationPipe(surveyResponsesQuery))
    query: SurveyResponsesQuery,
  ) {
    return this.gateway.responsePage(tx, index, query);
  }

  @Get(':tx/:index/tally')
  @Header('Cache-Control', 'no-store')
  tally(
    @Param(surveyRef) { tx, index }: Reference,
    @Query(new ZodValidationPipe(surveyTallyQuery)) { count }: SurveyTallyQuery,
  ) {
    return this.read.tally(tx, index, count);
  }

  @Get(':tx/:index/cancellations')
  @Header('Cache-Control', 'no-store')
  cancellations(
    @Param(surveyRef) { tx, index }: Reference,
    @Query(pageQuery) query: SurveyPageQuery,
  ) {
    return this.gateway.cancellations(tx, index, query);
  }

  @Get(':tx/:index/presentation')
  @Header('Cache-Control', 'no-store')
  presentation(@Param(surveyRef) { tx, index }: Reference) {
    return this.read.presentation(tx, index);
  }
}
