import {
  Body,
  Controller,
  Header,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/validation';
import {
  surveyBuildRequest,
  surveyCancelRequest,
  type SurveyBuildRequest,
  type SurveyCancelRequest,
} from './survey-build.contract';
import {
  publicAnswerRequest,
  type PublicAnswerRequest,
} from './survey-public-answer';
import { SurveyBuildService } from './survey-build.service';
import { surveyIndex, surveyTx } from './surveys-read.contract';

const reference = z.object({ tx: surveyTx, index: surveyIndex });
type Reference = z.infer<typeof reference>;
const buildBody = new ZodValidationPipe(surveyBuildRequest);

/** Every route re-checks the governance session; the owner is the session's key. */
@Controller('surveys')
export class SurveyBuildController {
  constructor(private readonly builds: SurveyBuildService) {}

  @Post('size')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  size(@Req() request: Request, @Body(buildBody) input: SurveyBuildRequest) {
    return this.builds.size(request, input);
  }

  @Post('build')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  build(@Req() request: Request, @Body(buildBody) input: SurveyBuildRequest) {
    return this.builds.build(request, input);
  }

  @Post(':tx/:index/answer/build')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  answer(
    @Req() request: Request,
    @Param(new ZodValidationPipe(reference)) { tx, index }: Reference,
    @Body(new ZodValidationPipe(publicAnswerRequest))
    input: PublicAnswerRequest,
  ) {
    return this.builds.answer(request, tx, index, input);
  }

  @Post(':tx/:index/cancel/build')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  cancel(
    @Req() request: Request,
    @Param(new ZodValidationPipe(reference)) { tx, index }: Reference,
    @Body(new ZodValidationPipe(surveyCancelRequest))
    input: SurveyCancelRequest,
  ) {
    return this.builds.cancel(request, tx, index, input);
  }
}
