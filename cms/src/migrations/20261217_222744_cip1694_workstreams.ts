import { type MigrateUpArgs, type MigrateDownArgs, sql } from '@payloadcms/db-postgres';
import { bundledWorkstreams } from '../workstreams/content';

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TYPE "public"."enum_cip_1694_workstreams_status" AS ENUM('draft', 'published');
    CREATE TYPE "public"."enum__cip_1694_workstreams_v_version_status" AS ENUM('draft', 'published');
    CREATE TABLE "cip_1694_workstreams" (
      "id" serial PRIMARY KEY NOT NULL,
      "content" jsonb,
      "_status" "enum_cip_1694_workstreams_status" DEFAULT 'draft',
      "updated_at" timestamp(3) with time zone,
      "created_at" timestamp(3) with time zone
    );
    CREATE TABLE "_cip_1694_workstreams_v" (
      "id" serial PRIMARY KEY NOT NULL,
      "version_content" jsonb,
      "version__status" "enum__cip_1694_workstreams_v_version_status" DEFAULT 'draft',
      "version_updated_at" timestamp(3) with time zone,
      "version_created_at" timestamp(3) with time zone,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "latest" boolean
    );
    CREATE INDEX "cip_1694_workstreams__status_idx" ON "cip_1694_workstreams" USING btree ("_status");
    CREATE INDEX "_cip_1694_workstreams_v_version_version__status_idx" ON "_cip_1694_workstreams_v" USING btree ("version__status");
    CREATE INDEX "_cip_1694_workstreams_v_created_at_idx" ON "_cip_1694_workstreams_v" USING btree ("created_at");
    CREATE INDEX "_cip_1694_workstreams_v_updated_at_idx" ON "_cip_1694_workstreams_v" USING btree ("updated_at");
    CREATE INDEX "_cip_1694_workstreams_v_latest_idx" ON "_cip_1694_workstreams_v" USING btree ("latest");
  `);
  await db.execute(sql`
    WITH initial AS (
      INSERT INTO cip_1694_workstreams (content, _status, created_at, updated_at)
      VALUES (${JSON.stringify(bundledWorkstreams)}::jsonb, 'published', now(), now())
      RETURNING content, created_at, updated_at
    )
    INSERT INTO _cip_1694_workstreams_v
      (version_content, version__status, version_created_at, version_updated_at, latest)
    SELECT content, 'published', created_at, updated_at, true FROM initial;
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE "cip_1694_workstreams";
    DROP TABLE "_cip_1694_workstreams_v";
    DROP TYPE "public"."enum_cip_1694_workstreams_status";
    DROP TYPE "public"."enum__cip_1694_workstreams_v_version_status";
  `);
}
