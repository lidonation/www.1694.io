import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CycleSummaryService } from './cycle-summary.service';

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
    const failed =
      (summary.kind === 'closed-per-proposal' &&
        summary.cards.awardedAndDistributed.distribution.state === 'failed') ||
      (summary.kind === 'lump-sum' &&
        summary.cards.lumpSum.vote.state === 'failed');
    response.setHeader(
      'Cache-Control',
      failed ? 'no-store' : 'public, max-age=60',
    );
    return summary;
  }
}
