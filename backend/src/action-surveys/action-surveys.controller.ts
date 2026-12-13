import { Controller, Get, Header, Param } from '@nestjs/common';
import { ZodValidationPipe } from '../common/validation';
import { actionRef } from './action-surveys.contract';
import { ActionSurveysService } from './action-surveys.service';

@Controller()
export class ActionSurveysController {
  constructor(private readonly surveys: ActionSurveysService) {}

  @Get('voting-center/actions/:action/survey')
  @Header('Cache-Control', 'no-store')
  read(@Param('action', new ZodValidationPipe(actionRef)) action: string) {
    return this.surveys.read(action);
  }
}
