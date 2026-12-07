import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Spec 18 decisions 12 and 15: an approved claim ends when its manager stops or Lido Nation removes them. */
export class EntityClaimEnded1796424600000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await this.dropChecks(r);
    await r.query(`
      ALTER TABLE entity_claims
        ADD COLUMN ended_at timestamptz CHECK(isfinite(ended_at)),
        ADD COLUMN ended_by text CHECK(ended_by IN ('The entity','Lido Nation')),
        ADD COLUMN end_reason text,
        ADD CONSTRAINT entity_claims_state_check
          CHECK(state IN ('submitted','in_review','approved','declined','ended')),
        ADD CONSTRAINT entity_claims_decided
          CHECK((state IN ('approved','declined','ended')) = (decided_at IS NOT NULL)),
        ADD CONSTRAINT entity_claims_ended
          CHECK((state='ended') = (ended_at IS NOT NULL) AND (ended_at IS NULL) = (ended_by IS NULL)),
        ADD CONSTRAINT entity_claims_end_reason
          CHECK(CASE WHEN ended_by='Lido Nation' THEN COALESCE(length(btrim(end_reason)),0) BETWEEN 1 AND 5000
            ELSE end_reason IS NULL END);
      CREATE INDEX entity_claim_managers ON entity_claims(entity_id,decided_at,id) WHERE state='approved';
    `);
  }

  async down(r: QueryRunner) {
    const [{ used }] = (await r.query(
      `SELECT EXISTS(SELECT 1 FROM entity_claims WHERE state='ended') AS used`,
    )) as { used: boolean }[];
    // An ended claim has no earlier state to return to; roll forward instead.
    if (used)
      throw new Error(
        'Ended entity claims exist; roll forward to preserve who managed what',
      );
    await r.query(`
      DROP INDEX entity_claim_managers;
      ALTER TABLE entity_claims
        DROP CONSTRAINT entity_claims_end_reason,
        DROP CONSTRAINT entity_claims_ended,
        DROP CONSTRAINT entity_claims_decided,
        DROP CONSTRAINT entity_claims_state_check,
        DROP COLUMN end_reason,
        DROP COLUMN ended_by,
        DROP COLUMN ended_at,
        ADD CONSTRAINT entity_claims_state_check
          CHECK(state IN ('submitted','in_review','approved','declined')),
        ADD CONSTRAINT entity_claims_decided
          CHECK((state IN ('approved','declined')) = (decided_at IS NOT NULL));
    `);
  }

  /** The first migration left these checks unnamed; find them by what they say. */
  private async dropChecks(r: QueryRunner) {
    const rows = (await r.query(
      `SELECT conname AS name FROM pg_constraint
       WHERE conrelid='entity_claims'::regclass AND contype='c'
         AND (conname='entity_claims_state_check'
           OR pg_get_constraintdef(oid) LIKE '%decided_at IS NOT NULL%')`,
    )) as { name: string }[];
    if (rows.length !== 2)
      throw new Error(
        'entity_claims checks are not the ones this migration replaces',
      );
    for (const { name } of rows)
      await r.query(`ALTER TABLE entity_claims DROP CONSTRAINT "${name}"`);
  }
}
