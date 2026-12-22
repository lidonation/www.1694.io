import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** Serves the files the queue built; nothing is generated on request. */
@Controller('sitemaps')
export class SitemapController {
  constructor(@InjectDataSource('default') private readonly db: DataSource) {}

  @Get()
  async index() {
    const rows: { name: string; built_at: Date }[] = await this.db.query(
      'SELECT name, built_at FROM sitemap_files ORDER BY name',
    );
    return {
      files: rows.map((row) => ({ name: row.name, builtAt: row.built_at })),
    };
  }

  @Get(':name')
  async file(@Param('name') name: string) {
    const [row]: { paths: string[] }[] = await this.db.query(
      'SELECT paths FROM sitemap_files WHERE name = $1',
      [name],
    );
    if (!row) throw new NotFoundException();
    return { paths: row.paths };
  }
}
