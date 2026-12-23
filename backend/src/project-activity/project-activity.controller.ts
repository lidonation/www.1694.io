import {
  Controller,
  Get,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Response } from 'express';
import { DataSource } from 'typeorm';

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

  private async read(part: 'page' | 'summary' | 'work', res: Response) {
    const [row]: { data: unknown; refreshed_at: Date }[] = await this.db.query(
      `SELECT ${part} AS data, refreshed_at FROM project_activity`,
    );
    if (!row)
      throw new ServiceUnavailableException('Project data is not ready yet');
    res.setHeader('Cache-Control', cached);
    return { refreshedAt: row.refreshed_at, data: row.data };
  }
}
