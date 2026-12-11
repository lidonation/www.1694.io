import { Controller, Get, Inject, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { GroupDetailService } from './group-detail.service';

@Controller('funding-groups')
export class GroupDetailController {
  constructor(
    @Inject(GroupDetailService) private readonly details: GroupDetailService,
  ) {}

  @Get(':slug')
  async read(
    @Param('slug') slug: string,
    @Query('cycle') cycle: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const detail = await this.details.read(slug, cycle);
    response.setHeader(
      'Cache-Control',
      detail.process.status === 'read-failed' ||
        detail.ownWork.status === 'read-failed'
        ? 'no-store'
        : 'public, max-age=60',
    );
    return detail;
  }
}
