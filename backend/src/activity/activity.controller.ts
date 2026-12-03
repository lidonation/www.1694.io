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
  /** Current epoch, all activity. A changed vote counts its latest choice per DRep/action;
   * the feed still lists every recorded vote. Delegations are individual incoming entries.
   */
  @Get('figures')
  @Header('Cache-Control', 'no-store')
  getFigures() {
    return this.activity.getFigures();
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
