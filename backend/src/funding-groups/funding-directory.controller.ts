import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import {
  fundingDirectoryQuerySchema,
  type FundingDirectoryQuery,
} from './funding-directory.contract';
import { FundingDirectoryService } from './funding-directory.service';
import { hasFailedFigure } from './cycle-summary.service';

@Controller('funding-groups')
export class FundingDirectoryController {
  constructor(private readonly directory: FundingDirectoryService) {}
  @Get()
  async findAll(
    @Query(new ZodValidationPipe(fundingDirectoryQuerySchema))
    query: FundingDirectoryQuery,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.directory.read(query);
    const failed =
      hasFailedFigure(result) ||
      result.entries.some(
        (entry) =>
          entry.fundingSummary.state === 'unavailable' &&
          entry.fundingSummary.retryable,
      );
    response.setHeader(
      'Cache-Control',
      failed ? 'no-store' : 'public, max-age=60',
    );
    return result;
  }
}
