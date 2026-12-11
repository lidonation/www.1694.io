import { Controller, Get, Query } from '@nestjs/common';
import { ZodValidationPipe } from 'src/common/validation';
import { entitiesQuerySchema, type EntitiesQuery } from './entities.schemas';
import { EntitiesService } from './entities.service';

@Controller('entities')
export class EntitiesController {
  constructor(private readonly entities: EntitiesService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(entitiesQuerySchema)) query: EntitiesQuery,
  ) {
    return this.entities.list(query);
  }
}
