import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #914: the last good copy of every Project Catalyst proposal linked to an entity. The daily
 * `catalyst-proposals` queue job writes the three tables: docs/specs/914-saved-catalyst-awards.md.
 */
export class CatalystProposals1798707600000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      -- One row for each proposal, however many entities it is linked to.
      CREATE TABLE catalyst_proposals (
        id text PRIMARY KEY CHECK(length(btrim(id))>0),
        title text NOT NULL,
        fund text,
        campaign text,
        status text,
        funding_status text,
        -- Null when Catalyst Explorer gives no amount, which is not 0.
        amount_requested numeric,
        amount_received numeric,
        currency text,
        link text,
        slug text,
        read_at timestamptz NOT NULL
      );
      -- When all proposals of an entity were last read. Without a row, nothing is known yet.
      CREATE TABLE catalyst_entity_reads (
        entity_slug text PRIMARY KEY CHECK(length(btrim(entity_slug))>0),
        read_at timestamptz NOT NULL
      );
      CREATE TABLE catalyst_entity_proposals (
        entity_slug text NOT NULL REFERENCES catalyst_entity_reads ON DELETE CASCADE,
        proposal_id text NOT NULL REFERENCES catalyst_proposals ON DELETE CASCADE,
        -- The Catalyst Explorer group it was found in; null when it is linked by its ID.
        group_id text,
        PRIMARY KEY(entity_slug,proposal_id)
      );
      CREATE INDEX catalyst_entity_proposals_proposal ON catalyst_entity_proposals(proposal_id);
    `);
  }

  async down(r: QueryRunner) {
    await r.query(
      'DROP TABLE catalyst_entity_proposals,catalyst_entity_reads,catalyst_proposals',
    );
  }
}
