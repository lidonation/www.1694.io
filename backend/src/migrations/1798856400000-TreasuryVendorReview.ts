import type { MigrationInterface, QueryRunner } from 'typeorm';

/** #940: the vendor of a project has its own evidence and reviewer, apart from the match. */
export class TreasuryVendorReview1798856400000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      ALTER TABLE treasury_action_matches
        ADD COLUMN vendor_evidence text CHECK(length(btrim(vendor_evidence))>0),
        ADD COLUMN vendor_reviewer text CHECK(length(btrim(vendor_reviewer))>0),
        ADD COLUMN vendor_reviewed_on date CHECK(isfinite(vendor_reviewed_on));
      -- Until now a vendor was public as soon as its match was reviewed.
      UPDATE treasury_action_matches
        SET vendor_evidence=evidence,vendor_reviewer=reviewer,vendor_reviewed_on=reviewed_on
        WHERE vendor_entity_id IS NOT NULL AND reviewer IS NOT NULL;
      ALTER TABLE treasury_action_matches
        ADD CONSTRAINT treasury_vendor_review_whole
          CHECK((vendor_reviewer IS NULL)=(vendor_reviewed_on IS NULL)),
        ADD CONSTRAINT treasury_vendor_review_evidence
          CHECK(vendor_reviewer IS NULL OR vendor_evidence IS NOT NULL),
        -- No vendor, with evidence and a reviewer, means that we looked and found none.
        ADD CONSTRAINT treasury_vendor_evidence_of
          CHECK(vendor_evidence IS NULL OR vendor_entity_id IS NOT NULL OR vendor_reviewer IS NOT NULL);
    `);
  }

  /** The code before this publishes every vendor of a reviewed match, so the suggested ones go. */
  async down(r: QueryRunner) {
    await r.query(`
      UPDATE treasury_action_matches SET vendor_entity_id=NULL,vendor_evidence=NULL
        WHERE reviewer IS NOT NULL AND vendor_reviewer IS NULL;
      ALTER TABLE treasury_action_matches
        DROP COLUMN vendor_evidence, DROP COLUMN vendor_reviewer, DROP COLUMN vendor_reviewed_on;
    `);
  }
}
