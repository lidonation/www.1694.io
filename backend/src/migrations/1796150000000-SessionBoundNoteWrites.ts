import type { MigrationInterface, QueryRunner } from 'typeorm';
export class SessionBoundNoteWrites1796150000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ DECLARE c record; BEGIN
      FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='note'::regclass AND contype='u'
        AND conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='note'::regclass AND attname='title')]::smallint[]
      LOOP EXECUTE format('ALTER TABLE note DROP CONSTRAINT %I',c.conname); END LOOP;
    END $$`);
    await queryRunner.query(`ALTER TABLE note ADD CONSTRAINT "UQ_note_drep_title" UNIQUE ("drepId",title),
      ADD COLUMN version integer NOT NULL DEFAULT 1,
      ADD COLUMN "editedAt" timestamp, ADD COLUMN "publishedAt" timestamp,
      ADD COLUMN links jsonb NOT NULL DEFAULT '[]', ADD COLUMN attachments jsonb NOT NULL DEFAULT '[]'`);
    await queryRunner.query(
      `CREATE TABLE note_publish_request (drep_id integer NOT NULL, key varchar(128) NOT NULL, note_id integer NOT NULL, PRIMARY KEY(drep_id,key))`,
    );
    await queryRunner.query(
      `UPDATE note SET "publishedAt"="createdAt" WHERE visibility IN ('everyone','delegators')`,
    );
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    // Adding the global constraint first fails safely if DReps now share titles.
    await queryRunner.query(
      `ALTER TABLE note ADD CONSTRAINT "UQ_note_title_legacy" UNIQUE(title)`,
    );
    await queryRunner.query('DROP TABLE note_publish_request');
    await queryRunner.query(`ALTER TABLE note DROP CONSTRAINT "UQ_note_drep_title",
      DROP COLUMN version, DROP COLUMN "editedAt", DROP COLUMN "publishedAt", DROP COLUMN links, DROP COLUMN attachments`);
  }
}
