import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #980: the work in code that a treasury withdrawal paid for. The daily `github-activity`
 * queue job writes both tables: docs/specs/980-work-done-tab.md.
 */
export class GithubRepositoryWork1798848000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE github_repository_work (
        repository_id text PRIMARY KEY REFERENCES github_repositories(id) ON DELETE CASCADE,
        read_at timestamptz NOT NULL,
        -- The first day (UTC) that was read. The last number is the day of the reading.
        first_day date NOT NULL,
        daily_commits integer[] NOT NULL CHECK(cardinality(daily_commits)>0
          AND array_position(daily_commits,NULL) IS NULL AND 0<=ALL(daily_commits))
      );
      CREATE TABLE github_work_items (
        repository_id text NOT NULL REFERENCES github_repository_work(repository_id) ON DELETE CASCADE,
        url text NOT NULL CHECK(url ~ '^https://github\\.com/[^[:space:]]+$'),
        kind text NOT NULL CHECK(kind IN ('issue','pull_request','release')),
        -- A release has a name and no number.
        number integer CHECK(number>0),
        title text NOT NULL,
        state text NOT NULL,
        updated_at timestamptz NOT NULL,
        -- When it was closed, merged or published. Null while an issue is open.
        finished_at timestamptz,
        PRIMARY KEY(repository_id,url),
        CHECK((number IS NULL)=(kind='release')),
        CHECK((finished_at IS NULL)=(state='open')),
        CHECK(CASE kind WHEN 'issue' THEN state IN ('open','closed')
          WHEN 'pull_request' THEN state='merged' ELSE state='published' END)
      );
      ALTER TABLE entity_work_links ADD progress_name text CHECK(length(btrim(progress_name))>0),
        ADD progress_url text CHECK(progress_url ~ '^https://[^[:space:]]+$'),
        ADD CONSTRAINT entity_work_link_progress CHECK((progress_name IS NULL)=(progress_url IS NULL));
    `);
    // The tracker that the team of "IO: Consensus Initiative" keeps itself.
    await r.query(`UPDATE entity_work_links SET progress_name='Leios tracker',progress_url='https://engineering.iog.io/leios'
      WHERE kind='github_repository' AND ref='input-output-hk/ouroboros-leios' AND network='mainnet'
        AND award_source='cardano_treasury' AND award_id='73e171a4c0730b4b59ecae271ab89f12a9d56360b02920e1f95107dbdc1d6762#2'`);
  }

  async down(r: QueryRunner) {
    await r.query(`
      ALTER TABLE entity_work_links DROP progress_name,DROP progress_url;
      DROP TABLE github_work_items,github_repository_work;
    `);
  }
}
