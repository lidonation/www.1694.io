import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #888: a year of activity for every repository in `entity_work_items`. The daily
 * `github-activity` queue job writes both tables: docs/specs/888-github-activity.md.
 */
export class GithubRepositories1798509600000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE github_repositories (
        -- GitHub's own ID, which a repository keeps when it is renamed or moved.
        id text PRIMARY KEY CHECK(length(btrim(id))>0),
        name text NOT NULL CHECK(name ~ '^[^/[:space:]]+/[^/[:space:]]+$'),
        url text NOT NULL CHECK(url ~ '^https://github\\.com/[^[:space:]]+$'),
        -- When GitHub was last asked whether the repository is still there.
        checked_at timestamptz NOT NULL,
        -- Deleted or made private. What was read before stays.
        missing_since timestamptz,

        -- The last good reading. All empty until the first one.
        read_at timestamptz,
        description text,
        language text,
        -- The branch whose commits are counted, and no other. Null for an empty repository.
        default_branch text,
        last_commit_at timestamptz,
        -- The Monday (UTC) that the first of the 52 weeks starts on.
        first_week date CHECK(extract(isodow FROM first_week)=1),
        weekly_commits integer[] CHECK(cardinality(weekly_commits)=52 AND array_position(weekly_commits,NULL) IS NULL AND 0<=ALL(weekly_commits)),
        weekly_versions integer[] CHECK(cardinality(weekly_versions)=52 AND array_position(weekly_versions,NULL) IS NULL AND 0<=ALL(weekly_versions)),
        CONSTRAINT github_repository_reading CHECK(num_nonnulls(read_at,first_week,weekly_commits,weekly_versions) IN (0,4))
      );

      -- The repositories that count as an entity's work: forks and those it leaves out are not here.
      CREATE TABLE entity_work_repositories (
        entity_id text NOT NULL,
        kind text NOT NULL CHECK(kind IN ('github_organisation','github_repository')),
        ref text NOT NULL,
        repository_id text NOT NULL REFERENCES github_repositories(id) ON DELETE CASCADE,
        PRIMARY KEY(entity_id,kind,ref,repository_id),
        FOREIGN KEY(entity_id,kind,ref) REFERENCES entity_work_items ON UPDATE CASCADE ON DELETE CASCADE
      );
      CREATE INDEX entity_work_repository_lookup ON entity_work_repositories(repository_id);
    `);
  }

  async down(r: QueryRunner) {
    await r.query('DROP TABLE entity_work_repositories,github_repositories');
  }
}
