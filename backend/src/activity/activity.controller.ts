import { Controller, Get, Header, Query, Param } from '@nestjs/common';
import { ZodValidationPipe } from 'src/common/validation';
import { ActivityService } from './activity.service';
import {
  activityQuerySchema,
  activityHeadSchema,
  activityGroupDaySchema,
  activityGroupQuerySchema,
} from './activity.schemas';
import type { ActivityQuery, ActivityGroupQuery } from './activity.schemas';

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
  @Get('groups/:day')
  @Header('Cache-Control', 'no-store')
  getGroupMembers(
    @Param('day', new ZodValidationPipe(activityGroupDaySchema)) day: string,
    @Query(new ZodValidationPipe(activityGroupQuerySchema))
    query: ActivityGroupQuery,
  ) {
    return this.activity.getGroupMembers(day, query);
  }
}
