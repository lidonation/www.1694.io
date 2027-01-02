import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Usage } from './ecosystems.source';
import type { Project } from './own-packages';

export type DueRepository = Project & { id: string };

/** Every write names the time its run started, so an older run never undoes a newer one. */
@Injectable()
export class RepositoryUsageStore {
  constructor(@InjectDataSource('default') private readonly db: DataSource) {}

  /**
   * Repositories not read since `readBefore` nor tried since `triedBefore`, the one tried
   * longest ago first. Its language decides what counts as a package, so GitHub comes first.
   */
  due(readBefore: Date, triedBefore: Date): Promise<DueRepository[]> {
    return this.db.query(
      `SELECT r.id,r.name,r.url,r.language FROM github_repositories r
       LEFT JOIN repository_usage u ON u.repository_id=r.id
       WHERE r.missing_since IS NULL AND r.read_at IS NOT NULL
         AND (u.read_at IS NULL OR u.read_at<$1) AND (u.tried_at IS NULL OR u.tried_at<$2)
       ORDER BY u.tried_at NULLS FIRST,r.id`,
      [readBefore, triedBefore],
    );
  }

  async markTried(ids: string[], startedAt: Date) {
    await this.db.query(
      `INSERT INTO repository_usage AS u(repository_id,tried_at)
       SELECT id,$2 FROM github_repositories WHERE id=ANY($1)
       ON CONFLICT(repository_id) DO UPDATE SET tried_at=EXCLUDED.tried_at WHERE u.tried_at<EXCLUDED.tried_at`,
      [ids, startedAt],
    );
  }

  async save(
    id: string,
    { packages, figuresFrom, complete, dependents }: Usage,
    startedAt: Date,
  ) {
    await this.db.transaction(async (db) => {
      const saved: unknown[] = await db.query(
        `INSERT INTO repository_usage AS u(repository_id,tried_at,read_at,packages,figures_from,complete)
         SELECT id,$2,$2,$3,$4,$5 FROM github_repositories WHERE id=$1
         ON CONFLICT(repository_id) DO UPDATE SET tried_at=EXCLUDED.tried_at,read_at=EXCLUDED.read_at,
           packages=EXCLUDED.packages,figures_from=EXCLUDED.figures_from,complete=EXCLUDED.complete
         WHERE u.tried_at<=EXCLUDED.tried_at RETURNING repository_id`,
        [id, startedAt, packages, figuresFrom, complete],
      );
      // A newer run was here first, or the repository is no longer held.
      if (!saved.length) return;
      await db.query(
        'DELETE FROM repository_dependents WHERE repository_id=$1',
        [id],
      );
      await db.query(
        `INSERT INTO repository_dependents(repository_id,url,name,stars)
         SELECT $1,d.url,d.name,d.stars FROM jsonb_to_recordset($2::jsonb) d(url text,name text,stars integer)`,
        [id, JSON.stringify(dependents)],
      );
    });
  }
}
