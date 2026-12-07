import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  EntityReviewerGuard,
  type EntityReviewRequest,
} from '../auth/guards/entity-reviewer.guard';
import { ZodValidationPipe } from '../common/validation';
import { actionRef, pinSchema, type Pin } from './action-surveys.contract';
import { ActionSurveysService } from './action-surveys.service';

@Controller()
export class ActionSurveysController {
  constructor(private readonly surveys: ActionSurveysService) {}

  @Get('voting-center/actions/:action/survey')
  @Header('Cache-Control', 'no-store')
  read(@Param('action', new ZodValidationPipe(actionRef)) action: string) {
    return this.surveys.read(action);
  }

  @Post('entity-review/action-surveys/pin')
  @UseGuards(EntityReviewerGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  pin(
    @Body(new ZodValidationPipe(pinSchema)) pin: Pin,
    @Req() request: EntityReviewRequest,
  ) {
    return this.surveys.pin(pin, request.entityReviewer.stakeKey);
  }
}
