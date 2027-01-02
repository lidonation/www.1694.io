import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #955: how many people build a repository, how many copies others made of it, and which
 * projects use its packages. The `github-activity` job writes the columns and the
 * `repository-usage` job the tables: docs/specs/955-repository-reach.md.
 */
export class RepositoryReach1798800000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      -- Null until the first reading after this change: "not read yet", never zero.
      ALTER TABLE github_repositories
        ADD COLUMN contributors integer CHECK(contributors>=0),
        ADD COLUMN forks integer CHECK(forks>=0);

      CREATE TABLE repository_usage (
        repository_id text PRIMARY KEY REFERENCES github_repositories(id) ON DELETE CASCADE,
        -- The last attempt, so that one repository that keeps failing does not hold up the others.
        tried_at timestamptz NOT NULL,

        -- The last good reading. All empty until the first one.
        read_at timestamptz,
        -- How many packages of the project itself were found. 0 is "no package", not "no use".
        packages integer CHECK(packages>=0),
        -- The oldest date of the source's own copy of those packages.
        figures_from timestamptz,
        -- False when the project has more users than one reading takes in.
        complete boolean,
        CONSTRAINT repository_usage_reading CHECK(num_nonnulls(read_at,packages,complete) IN (0,3)),
        CONSTRAINT repository_usage_figures CHECK((COALESCE(packages,0)>0)=(figures_from IS NOT NULL))
      );

      -- Public repositories that name one of those packages. The entity's own are here too:
      -- which ones are its own depends on the entity, so the reader leaves them out.
      CREATE TABLE repository_dependents (
        repository_id text NOT NULL REFERENCES repository_usage ON DELETE CASCADE,
        url text NOT NULL CHECK(url ~ '^https://[^[:space:]]+$'),
        name text NOT NULL CHECK(length(btrim(name))>0),
        stars integer NOT NULL CHECK(stars>=0),
        PRIMARY KEY(repository_id,url)
      );
    `);
  }

  async down(r: QueryRunner) {
    await r.query(`
      DROP TABLE repository_dependents,repository_usage;
      ALTER TABLE github_repositories DROP COLUMN contributors,DROP COLUMN forks;
    `);
  }
}
