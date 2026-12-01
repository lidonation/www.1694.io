import type { MigrationInterface, QueryRunner } from 'typeorm';

export class NoteDeletionIntegrity1796160000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE notification ADD COLUMN "sourceNoteId" integer
      REFERENCES note(id); CREATE INDEX "IDX_notification_source_note" ON notification("sourceNoteId")`);
    // Legacy note links contain the profile alias and the note's creation millisecond.
    // Reply/reaction messages without a link cannot be attributed safely.
    await runner.query(`WITH links AS (
      SELECT n.id,link[1] AS alias,link[2]::bigint AS start_ms,link[3]::bigint AS end_ms
      FROM notification n CROSS JOIN LATERAL regexp_matches(n.message,
        '\\(/dreps/([^/?[:space:]()]+)\\?start=(-?[0-9]{1,16})&end=([0-9]{1,16})\\)', 'g') link
      WHERE n.title IN ('New Note','New Comment','Note Reaction')
    ), matches AS (
      SELECT links.id AS notification_id,min(note.id) AS note_id FROM links
      JOIN note ON floor(extract(epoch FROM note."createdAt")*1000)::bigint=links.end_ms
      JOIN signature s ON s."drepId"=note."drepId" AND links.alias IN (s.drep_bech32,s."voterId")
      WHERE links.start_ms=links.end_ms-432000000
      GROUP BY links.id HAVING count(DISTINCT note.id)=1
    ) UPDATE notification n SET "sourceNoteId"=m.note_id FROM matches m WHERE n.id=m.notification_id`);
    await runner.query(`CREATE FUNCTION note_root_id(parent_id integer,parent_entity text) RETURNS integer
      LANGUAGE sql STABLE AS $$
      WITH RECURSIVE ancestors AS (
        SELECT id,"parentId","parentEntity" FROM comment WHERE parent_entity='comment' AND id=parent_id
        UNION
        SELECT c.id,c."parentId",c."parentEntity" FROM comment c JOIN ancestors a
          ON a."parentEntity"='comment' AND c.id=a."parentId"
      ) SELECT CASE WHEN parent_entity='note' THEN parent_id ELSE
          (SELECT "parentId" FROM ancestors WHERE "parentEntity"='note' LIMIT 1) END
      $$`);
    await runner.query(`CREATE FUNCTION guard_note_child() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE root_id integer; parent_id integer; parent_entity text;
      BEGIN
        IF TG_TABLE_NAME='attachment' THEN
          parent_id=NEW.parentid; parent_entity=NEW.parententity::text;
        ELSE
          parent_id=NEW."parentId"; parent_entity=NEW."parentEntity"::text;
        END IF;
        IF parent_entity NOT IN ('note','comment') THEN RETURN NEW; END IF;
        root_id=note_root_id(parent_id,parent_entity);
        PERFORM id FROM note WHERE id=root_id AND "deletedAt" IS NULL FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'This note is not available.' USING ERRCODE='23503'; END IF;
        RETURN NEW;
      END $$`);
    for (const table of ['comment', 'reaction', 'attachment']) {
      await runner.query(`CREATE TRIGGER guard_note_child BEFORE INSERT OR UPDATE ON ${table}
        FOR EACH ROW EXECUTE FUNCTION guard_note_child()`);
    }
  }
  async down(runner: QueryRunner): Promise<void> {
    for (const table of ['attachment', 'reaction', 'comment'])
      await runner.query(`DROP TRIGGER guard_note_child ON ${table}`);
    await runner.query(`DROP FUNCTION guard_note_child(); DROP FUNCTION note_root_id(integer,text);
      DROP INDEX "IDX_notification_source_note"; ALTER TABLE notification DROP COLUMN "sourceNoteId"`);
  }
}
