import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Spec 18: who started a claim's review, the domain a claim was checked against, and how a dispute was closed. */
export class EntityReviewQueues1796424400000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      ALTER TABLE entity_claims
        ADD COLUMN review_started_by text CHECK(length(btrim(review_started_by))>0),
        ADD COLUMN checked_domain text CHECK(checked_domain=lower(checked_domain) AND length(checked_domain) BETWEEN 1 AND 253);
      UPDATE entity_claims c SET review_started_by=a.reviewer_stake_address
        FROM (SELECT DISTINCT ON (details->>'claimId') details->>'claimId' AS claim, reviewer_stake_address
              FROM entity_review_audit WHERE decision='claim_start_review'
              ORDER BY details->>'claimId', id) a
        WHERE a.claim=c.id::text AND c.review_started_at IS NOT NULL;
      UPDATE entity_claims c SET checked_domain=lower(split_part(c.email,'@',2))
        FROM entity_details d
        WHERE d.entity_id=c.entity_id AND d.field='website'
          AND lower(split_part(c.email,'@',2))=regexp_replace(lower(substring(d.value#>>'{}' FROM '^https?://([^/:?#]+)')),'^www\\.','');
      DROP INDEX entity_claim_queue;
      CREATE INDEX entity_claim_queue ON entity_claims(submitted_at,id) WHERE state IN ('submitted','in_review');
      ALTER TABLE entity_disputes
        ADD COLUMN closed_with_change boolean,
        ADD CONSTRAINT entity_disputes_change_when_closed CHECK(state='closed' OR closed_with_change IS NULL);
    `);
  }

  async down(r: QueryRunner) {
    await r.query(`
      ALTER TABLE entity_disputes DROP COLUMN closed_with_change;
      DROP INDEX entity_claim_queue;
      CREATE INDEX entity_claim_queue ON entity_claims(submitted_at,id)
        WHERE email_confirmed_at IS NOT NULL AND state IN ('submitted','in_review');
      ALTER TABLE entity_claims DROP COLUMN checked_domain, DROP COLUMN review_started_by;
    `);
  }
}
