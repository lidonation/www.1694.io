import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const cached = 'public, max-age=60';

/** Serves the copy the queue saved; a request never reaches GitLab. */
@Controller('project-activity')
export class ProjectActivityController {
  constructor(@InjectDataSource('default') private readonly db: DataSource) {}

  @Get()
  @Header('Cache-Control', cached)
  page() {
    return this.read('page');
  }

  @Get('summary')
  @Header('Cache-Control', cached)
  summary() {
    return this.read('summary');
  }

  @Get('work')
  @Header('Cache-Control', cached)
  work() {
    return this.read('work');
  }

  private async read(part: 'page' | 'summary' | 'work') {
    const [row]: { data: unknown; refreshed_at: Date }[] = await this.db.query(
      `SELECT ${part} AS data, refreshed_at FROM project_activity`,
    );
    if (!row)
      throw new ServiceUnavailableException('Project data is not ready yet');
    return { refreshedAt: row.refreshed_at, data: row.data };
  }
}
