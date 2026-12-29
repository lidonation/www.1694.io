import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Snapshot } from './leaderboard.source';

@Injectable()
export class LeaderboardStore {
  constructor(@InjectDataSource('default') private readonly db: DataSource) {}

  /** One snapshot for each period and date. A file corrected under the same date replaces it. */
  async save({ days, generatedOn, apps }: Snapshot, readAt: Date) {
    await this.db.transaction(async (db) => {
      const saved: unknown[] = await db.query(
        `INSERT INTO app_leaderboard_snapshots AS s(days,generated_on,source,read_at)
         VALUES($1,$2,'cardano.org',$3)
         ON CONFLICT(days,generated_on) DO UPDATE SET read_at=EXCLUDED.read_at
         WHERE s.read_at<EXCLUDED.read_at RETURNING days`,
        [days, generatedOn, readAt],
      );
      // A newer run was here first.
      if (!saved.length) return;
      await db.query(
        'DELETE FROM app_leaderboard_figures WHERE days=$1 AND generated_on=$2',
        [days, generatedOn],
      );
      await db.query(
        `INSERT INTO app_leaderboard_figures(days,generated_on,label,name,transactions,rank)
         SELECT $1,$2,a.label,a.name,a.transactions,a.rank
         FROM jsonb_to_recordset($3::jsonb) a(label text,name text,transactions integer,rank integer)`,
        [days, generatedOn, JSON.stringify(apps)],
      );
    });
  }
}
