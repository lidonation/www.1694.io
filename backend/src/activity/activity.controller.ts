import { Controller, Get, Header, Query } from '@nestjs/common';
import { ZodValidationPipe } from 'src/common/validation';
import { ActivityService } from './activity.service';
import { activityQuerySchema, activityHeadSchema } from './activity.schemas';
import type { ActivityQuery } from './activity.schemas';

@Controller('misc/activity')
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getActivity(
    @Query(new ZodValidationPipe(activityQuerySchema)) query: ActivityQuery,
  ) {
    return this.activity.getActivity(query);
  }
  @Get('head')
  @Header('Cache-Control', 'no-store')
  getHead(
    @Query(new ZodValidationPipe(activityHeadSchema)) query: ActivityQuery,
  ) {
    return this.activity.getActivity(query, true);
  }
}
