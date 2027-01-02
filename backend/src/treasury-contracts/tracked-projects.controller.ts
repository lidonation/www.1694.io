import { Controller, Get, Header, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../common/validation';
import {
  compareProjectsSchema,
  listProjectsSchema,
  type CompareProjectsQuery,
  type ListProjectsQuery,
} from './tracked-projects.contract';
import { TrackedProjectsService } from './tracked-projects.service';

@Controller('treasury-projects')
export class TrackedProjectsController {
  constructor(private readonly projects: TrackedProjectsService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  list(
    @Query(new ZodValidationPipe(listProjectsSchema)) query: ListProjectsQuery,
  ) {
    return this.projects.list(query);
  }

  @Get('compare')
  @Header('Cache-Control', 'public, max-age=60')
  compare(
    @Query(new ZodValidationPipe(compareProjectsSchema))
    { project }: CompareProjectsQuery,
  ) {
    return this.projects.compare(project);
  }
}
