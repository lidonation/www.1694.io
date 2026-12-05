import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EntityDetails1796423000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE entity_detail_changes (
      id uuid PRIMARY KEY,
      entity_id text NOT NULL REFERENCES entities(id),
      field text NOT NULL CHECK(field IN ('name','logo','website')),
      old_value jsonb,
      new_value jsonb NOT NULL,
      submitted_by text NOT NULL,
      submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','superseded','approved','declined')),
      decided_at timestamptz,
      reason text,
      CHECK(state<>'declined' OR length(btrim(reason))>0)
    );
    CREATE UNIQUE INDEX entity_detail_one_pending ON entity_detail_changes(entity_id,field) WHERE state='pending';
    CREATE INDEX entity_detail_queue ON entity_detail_changes(submitted_at,id) WHERE state='pending';
    CREATE INDEX entity_detail_history ON entity_detail_changes(entity_id,submitted_at DESC,id);
    CREATE TABLE entity_logos (
      id uuid PRIMARY KEY,
      entity_id text NOT NULL REFERENCES entities(id),
      object_key text NOT NULL UNIQUE,
      size_bytes integer NOT NULL CHECK(size_bytes BETWEEN 1 AND 1000000),
      rights_statement text NOT NULL CHECK(rights_statement='I have the right to use this logo, and 1694.io may show it.'),
      rights_accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      uploaded_by text NOT NULL
    );`);
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE entity_logos,entity_detail_changes');
  }
}
