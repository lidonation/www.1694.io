import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { z } from 'zod';

// Only on an answer: a copy that is not ready yet must not be remembered.
const cached = 'public, max-age=60';

/** Serves the copy the queue saved; a request never reaches GitLab. */
@Controller('project-activity')
export class ProjectActivityController {
  constructor(@InjectDataSource('default') private readonly db: DataSource) {}

  @Get()
  page(@Res({ passthrough: true }) res: Response) {
    return this.read('page', res);
  }

  @Get('summary')
  summary(@Res({ passthrough: true }) res: Response) {
    return this.read('summary', res);
  }

  @Get('work')
  work(@Res({ passthrough: true }) res: Response) {
    return this.read('work', res);
  }

  /** One day's commits, newest first; a day without any is an empty list. */
  @Get('commits/:day')
  commits(
    @Param('day') day: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!z.iso.date().safeParse(day).success)
      throw new BadRequestException('The day must look like 2026-12-28');
    return this.read(`coalesce(commits->'days'->$1, '[]')`, res, [day]);
  }

  private async read(part: string, res: Response, values: string[] = []) {
    const [row]: { data: unknown; refreshed_at: Date }[] = await this.db.query(
      `SELECT ${part} AS data, refreshed_at FROM project_activity`,
      values,
    );
    if (!row)
      throw new ServiceUnavailableException('Project data is not ready yet');
    res.setHeader('Cache-Control', cached);
    return { refreshedAt: row.refreshed_at, data: row.data };
  }
}
