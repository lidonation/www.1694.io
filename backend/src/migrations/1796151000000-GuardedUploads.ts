import { Logger } from '@nestjs/common';
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Legacy rows may point at removed notes; the later note guard must not block their backfill or rollback. */
async function withoutNoteGuard(
  runner: QueryRunner,
  work: () => Promise<void>,
) {
  const guarded = (await runner.query(
    `SELECT 1 FROM pg_trigger WHERE tgname='guard_note_child' AND tgrelid='attachment'::regclass`,
  )) as unknown[];
  if (guarded.length)
    await runner.query(
      'ALTER TABLE attachment DISABLE TRIGGER guard_note_child',
    );
  await work();
  if (guarded.length)
    await runner.query(
      'ALTER TABLE attachment ENABLE TRIGGER guard_note_child',
    );
}

export class GuardedUploads1796151000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE upload_legacy_relations AS SELECT id,"noteId","commentId" FROM attachment;
      CREATE TABLE upload_legacy_note_lists AS SELECT id,attachments FROM note`);
    await runner.query(`ALTER TABLE attachment ALTER COLUMN url DROP NOT NULL,
      ADD COLUMN "publicId" uuid NOT NULL DEFAULT gen_random_uuid(),
      ADD COLUMN "originalName" text,
      ADD COLUMN "objectKey" text,
      ADD COLUMN "mediaType" text,
      ADD COLUMN "sizeBytes" integer NOT NULL DEFAULT 0,
      ADD COLUMN uploader text,
      ADD COLUMN kind text NOT NULL DEFAULT 'note' CHECK (kind IN ('note','response','proposal')),
      ADD COLUMN "intendedNoteId" integer,
      ADD COLUMN "intendedDrepId" integer,
      ADD COLUMN "boundAt" timestamp,
      ADD COLUMN legacy boolean NOT NULL DEFAULT true,
      ADD CONSTRAINT "UQ_attachment_publicId" UNIQUE ("publicId")`);
    await withoutNoteGuard(runner, async () => {
      // Only recorded relationships count. Never infer ownership from a URL in text.
      await runner.query(`UPDATE attachment a SET "noteId"=n.id FROM note n
        WHERE a."noteId" IS NULL AND a.parententity='note' AND a.parentid=n.id AND a."commentId" IS NULL`);
      await runner.query(`UPDATE attachment a SET "commentId"=c.id FROM comment c
        WHERE a."commentId" IS NULL AND a.parententity='comment' AND a.parentid=c.id AND a."noteId" IS NULL`);
      await runner.query(`WITH RECURSIVE roots AS (
        SELECT id,"parentId" AS note_id FROM comment WHERE "parentEntity"='note'
        UNION SELECT c.id,r.note_id FROM comment c JOIN roots r ON c."parentId"=r.id WHERE c."parentEntity"='comment'
      ) UPDATE attachment a SET "intendedNoteId"=r.note_id,kind='response' FROM roots r WHERE a."commentId"=r.id`);
      await runner.query(`UPDATE attachment SET "originalName"=name,"sizeBytes"=coalesce(octet_length(url),0),
        "mediaType"=CASE "attachmentType"::text WHEN 'png' THEN 'image/png' WHEN 'jpg' THEN 'image/jpeg'
        WHEN 'gif' THEN 'image/gif' WHEN 'webp' THEN 'image/webp' WHEN 'pdf' THEN 'application/pdf' ELSE 'application/octet-stream' END,
        "boundAt"=CASE
         WHEN "commentId" IS NOT NULL AND ("intendedNoteId" IS NULL OR ("noteId" IS NOT NULL AND "noteId"<>"intendedNoteId")) THEN NULL
         WHEN "noteId" IS NOT NULL OR "commentId" IS NOT NULL THEN "createdAt" END`);
      // Text responses list only the uploads recorded against that text, including legacy files.
      await runner.query(`UPDATE note n SET attachments=coalesce((SELECT jsonb_agg(a.id ORDER BY a.id) FROM attachment a
        WHERE a."noteId"=n.id AND a."commentId" IS NULL AND a."deletedAt" IS NULL),'[]'::jsonb)`);
    });
    await runner.query(`CREATE INDEX attachment_uploader_unused ON attachment(uploader) WHERE "boundAt" IS NULL AND NOT legacy;
      CREATE INDEX attachment_note_uploads ON attachment("noteId");
      CREATE INDEX attachment_response_uploads ON attachment("commentId");
      CREATE TABLE upload_event (id bigserial PRIMARY KEY,stake_key text NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp());
      CREATE INDEX upload_event_window ON upload_event(stake_key,created_at);
      CREATE TABLE upload_object_delete (object_key text PRIMARY KEY,created_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
    // An outbox keeps physical deletions retryable, including deletes by another module.
    await runner.query(`CREATE FUNCTION queue_upload_object_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF OLD."objectKey" IS NOT NULL THEN INSERT INTO upload_object_delete(object_key) VALUES (OLD."objectKey") ON CONFLICT (object_key) DO UPDATE SET created_at=LEAST(upload_object_delete.created_at,clock_timestamp()); END IF;
      RETURN OLD; END $$;
      CREATE TRIGGER attachment_object_delete BEFORE DELETE ON attachment FOR EACH ROW EXECUTE FUNCTION queue_upload_object_delete();
      CREATE FUNCTION delete_note_uploads() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      DELETE FROM attachment WHERE "noteId"=OLD.id OR "intendedNoteId"=OLD.id; RETURN OLD; END $$;
      CREATE TRIGGER note_upload_delete BEFORE DELETE ON note FOR EACH ROW EXECUTE FUNCTION delete_note_uploads();
      CREATE FUNCTION delete_response_uploads() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      DELETE FROM attachment WHERE "commentId"=OLD.id; RETURN OLD; END $$;
      CREATE TRIGGER response_upload_delete BEFORE DELETE ON comment FOR EACH ROW EXECUTE FUNCTION delete_response_uploads()`);
    const [counts] =
      (await runner.query(`SELECT count(*)::text AS old_addresses,
      count(*) FILTER (WHERE "noteId" IS NULL AND "commentId" IS NULL)::text AS unrecorded FROM attachment`)) as {
        old_addresses: string;
        unrecorded: string;
      }[];
    new Logger('GuardedUploadsMigration').log(
      `Legacy API addresses: ${counts.old_addresses}; uploads without a recorded text: ${counts.unrecorded}`,
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    const [state] = (await runner.query(
      `SELECT (SELECT count(*) FROM attachment WHERE NOT legacy OR "objectKey" IS NOT NULL OR url IS NULL)+(SELECT count(*) FROM upload_object_delete) AS unsafe`,
    )) as { unsafe: number }[];
    if (Number(state.unsafe) > 0)
      throw new Error(
        'Restore database bytes from the verified backup/object store before rolling back guarded uploads.',
      );
    await runner.query(`DROP TRIGGER note_upload_delete ON note;
      DROP TRIGGER response_upload_delete ON comment;
      DROP TRIGGER attachment_object_delete ON attachment;
      DROP FUNCTION delete_note_uploads();DROP FUNCTION delete_response_uploads();DROP FUNCTION queue_upload_object_delete();`);
    await withoutNoteGuard(runner, async () => {
      await runner.query(`UPDATE attachment a SET "noteId"=old."noteId","commentId"=old."commentId" FROM upload_legacy_relations old WHERE old.id=a.id;
      UPDATE note n SET attachments=old.attachments FROM upload_legacy_note_lists old WHERE old.id=n.id;`);
    });
    await runner.query(`DROP TABLE upload_legacy_relations;DROP TABLE upload_legacy_note_lists;
      DROP TABLE upload_object_delete;DROP TABLE upload_event;
      DROP INDEX attachment_note_uploads;DROP INDEX attachment_response_uploads;
      ALTER TABLE attachment DROP COLUMN "publicId",DROP COLUMN "originalName",DROP COLUMN "objectKey",DROP COLUMN "mediaType",DROP COLUMN "sizeBytes",DROP COLUMN uploader,DROP COLUMN kind,
        DROP COLUMN "intendedNoteId",DROP COLUMN "intendedDrepId",DROP COLUMN "boundAt",DROP COLUMN legacy,ALTER COLUMN url SET NOT NULL`);
  }
}
