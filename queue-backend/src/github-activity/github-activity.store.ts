import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Repository, RepositoryActivity } from './github.source';
import type { Weeks } from './weeks';

/** An organisation or repository in the registry, as one entity holds it. */
export type WorkItem = {
  entityId: string;
  kind: 'github_organisation' | 'github_repository';
  ref: string;
  /** Names of repositories that do not count, without the organisation. */
  leftOut: string[];
};

/** Every write names the time its run started, so an older run never undoes a newer one. */
@Injectable()
export class GithubActivityStore {
  constructor(@InjectDataSource('default') private readonly db: DataSource) {}

  workItems(): Promise<WorkItem[]> {
    return this.db.query(
      `SELECT i.entity_id AS "entityId",i.kind,i.ref,
         ARRAY(SELECT o.repository FROM entity_work_left_out o
           WHERE o.entity_id=i.entity_id AND o.kind=i.kind AND o.ref=i.ref ORDER BY 1) AS "leftOut"
       FROM entity_work_items i WHERE i.kind IN ('github_organisation','github_repository')
       ORDER BY i.kind,i.ref,i.entity_id`,
    );
  }

  /** What an item holds now. A repository that is only absent keeps its place; one left out loses it. */
  async saveRepositories(
    { entityId, kind, ref, leftOut: names }: WorkItem,
    held: Repository[],
    leftOut: Repository[],
    startedAt: Date,
  ) {
    await this.db.transaction(async (db) => {
      await db.query(
        `INSERT INTO github_repositories AS r(id,name,url,checked_at)
         SELECT x.id,x.name,x.url,$2 FROM jsonb_to_recordset($1::jsonb) x(id text,name text,url text) ORDER BY x.id
         ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,url=EXCLUDED.url,checked_at=EXCLUDED.checked_at,missing_since=NULL
         WHERE r.checked_at<EXCLUDED.checked_at`,
        [JSON.stringify(held), startedAt],
      );
      const item = [entityId, kind, ref];
      await db.query(
        `INSERT INTO entity_work_repositories(entity_id,kind,ref,repository_id)
         SELECT i.entity_id,i.kind,i.ref,unnest($4::text[]) FROM entity_work_items i
         WHERE i.entity_id=$1 AND i.kind=$2 AND i.ref=$3 ON CONFLICT DO NOTHING`,
        [...item, held.map(({ id }) => id)],
      );
      // GitHub no longer finds a deleted or private repository, so its last name decides.
      await db.query(
        `DELETE FROM entity_work_repositories w USING github_repositories r
         WHERE w.entity_id=$1 AND w.kind=$2 AND w.ref=$3 AND r.id=w.repository_id
           AND (r.id=ANY($4) OR lower(r.name)=ANY($5))`,
        [
          ...item,
          leftOut.map(({ id }) => id),
          names.map((name) => `${ref}/${name}`),
        ],
      );
    });
  }

  /** Removes repositories that no entity holds any more. */
  async removeUnheld() {
    await this.db.query(
      `DELETE FROM github_repositories r
       WHERE NOT EXISTS(SELECT 1 FROM entity_work_repositories w WHERE w.repository_id=r.id)`,
    );
  }

  /** Repositories that this run has not come across yet. */
  async unseen(startedAt: Date): Promise<string[]> {
    const rows: { id: string }[] = await this.db.query(
      'SELECT id FROM github_repositories WHERE checked_at<$1 ORDER BY id',
      [startedAt],
    );
    return rows.map(({ id }) => id);
  }

  async saveAddress({ id, name, url }: Repository, startedAt: Date) {
    await this.db.query(
      `UPDATE github_repositories SET name=$2,url=$3,checked_at=$4,missing_since=NULL
       WHERE id=$1 AND checked_at<$4`,
      [id, name, url, startedAt],
    );
  }

  async markMissing(id: string, startedAt: Date) {
    await this.db.query(
      `UPDATE github_repositories SET checked_at=$2,missing_since=COALESCE(missing_since,$2)
       WHERE id=$1 AND checked_at<=$2`,
      [id, startedAt],
    );
  }

  /** Repositories last read before `before`: those never read first, then the oldest reading. */
  due(before: Date): Promise<{ id: string; name: string }[]> {
    return this.db.query(
      `SELECT id,name FROM github_repositories
       WHERE missing_since IS NULL AND (read_at IS NULL OR read_at<$1)
       ORDER BY read_at NULLS FIRST,id`,
      [before],
    );
  }

  async saveActivity(
    id: string,
    activity: RepositoryActivity,
    weeks: Weeks,
    startedAt: Date,
  ) {
    await this.db.query(
      `UPDATE github_repositories SET read_at=$2,description=$3,language=$4,default_branch=$5,
         last_commit_at=$6,first_week=$7,weekly_commits=$8,weekly_versions=$9,
         contributors=$10,forks=$11
       WHERE id=$1 AND (read_at IS NULL OR read_at<$2)`,
      [
        id,
        startedAt,
        activity.description,
        activity.language,
        activity.defaultBranch,
        activity.lastCommitAt,
        weeks.first.toISOString().slice(0, 10),
        activity.weeklyCommits,
        activity.weeklyVersions,
        activity.contributors,
        activity.forks,
      ],
    );
  }
}
