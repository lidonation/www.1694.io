import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CycleSummaryService, hasFailedFigure } from './cycle-summary.service';

@Controller('funding-groups/:group/cycles/:cycle/summary')
export class CycleSummaryController {
  constructor(private readonly summaries: CycleSummaryService) {}

  @Get()
  async getSummary(
    @Param('group') group: string,
    @Param('cycle') cycle: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const summary = await this.summaries.read(group, cycle);
    response.setHeader(
      'Cache-Control',
      hasFailedFigure(summary) ? 'no-store' : 'public, max-age=60',
    );
    return summary;
  }
}
