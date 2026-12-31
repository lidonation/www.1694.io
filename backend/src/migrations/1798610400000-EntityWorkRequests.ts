import type { MigrationInterface, QueryRunner } from 'typeorm';

/** #892: a tie request can also suggest work, or report a wrong link between work and an award. */
export class EntityWorkRequests1798610400000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      ALTER TABLE entity_tie_requests
        ADD kind text NOT NULL DEFAULT 'action' CHECK(kind IN ('action','suggest_work','report_link')),
        ADD work_kind text CHECK(work_kind IN ('github_organisation','github_repository','leaderboard_app')),
        ADD work_ref text CHECK(length(btrim(work_ref))>0),
        -- What the manager saw, for the reviewer, the Record and the messages.
        ADD work_title text CHECK(length(btrim(work_title))>0),
        ADD award_source text CHECK(length(btrim(award_source))>0),
        ADD award_id text CHECK(length(btrim(award_id))>0),
        ADD award_title text CHECK(length(btrim(award_title))>0),
        ALTER action_ref DROP NOT NULL,
        ALTER statement DROP NOT NULL,
        ADD CONSTRAINT entity_tie_request_subject CHECK(CASE WHEN kind='action'
          THEN num_nonnulls(action_ref,statement)=2
            AND num_nonnulls(work_kind,work_ref,work_title,award_source,award_id,award_title)=0
          ELSE num_nonnulls(action_ref,statement)=0
            AND num_nonnulls(work_kind,work_ref,work_title,evidence_url)=4
            AND (num_nonnulls(award_source,award_id,award_title)=3
              OR (kind='suggest_work' AND num_nonnulls(award_source,award_id,award_title)=0)) END);
      CREATE UNIQUE INDEX entity_tie_request_one_open_work ON entity_tie_requests
        (entity_id,network,kind,work_kind,work_ref,COALESCE(award_source,''),COALESCE(award_id,''))
        WHERE state='open' AND kind<>'action';
    `);
  }

  async down(r: QueryRunner) {
    await r.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM entity_tie_requests WHERE kind<>'action') THEN
          RAISE EXCEPTION 'Requests about work exist; roll forward to preserve history';
        END IF;
      END $$;
      DROP INDEX entity_tie_request_one_open_work;
      ALTER TABLE entity_tie_requests
        DROP CONSTRAINT entity_tie_request_subject,
        ALTER action_ref SET NOT NULL,
        ALTER statement SET NOT NULL,
        DROP kind, DROP work_kind, DROP work_ref, DROP work_title,
        DROP award_source, DROP award_id, DROP award_title;
    `);
  }
}
