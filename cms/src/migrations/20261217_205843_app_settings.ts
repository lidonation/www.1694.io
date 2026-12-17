import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "runtime_config_proposals" (
    "id" serial PRIMARY KEY NOT NULL,
    "based_on" numeric NOT NULL,
    "environment" varchar NOT NULL,
    "proposal" jsonb NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  ALTER TABLE "runtime_config_revisions" ADD COLUMN "audit" jsonb;
  ALTER TABLE "runtime_config_revisions" ADD COLUMN "promoted_preview_revision" numeric;
  CREATE INDEX "runtime_config_proposals_based_on_idx" ON "runtime_config_proposals" USING btree ("based_on");
  CREATE INDEX "runtime_config_proposals_updated_at_idx" ON "runtime_config_proposals" USING btree ("updated_at");
  CREATE INDEX "runtime_config_proposals_created_at_idx" ON "runtime_config_proposals" USING btree ("created_at");
  CREATE UNIQUE INDEX "runtime_config_revisions_promoted_preview_revision_idx" ON "runtime_config_revisions" USING btree ("promoted_preview_revision");
  CREATE TRIGGER "runtime_config_proposals_append_only" BEFORE UPDATE OR DELETE ON "runtime_config_proposals"
    FOR EACH ROW EXECUTE FUNCTION "runtime_config_revisions_append_only"();
  CREATE TRIGGER "runtime_config_proposals_no_truncate" BEFORE TRUNCATE ON "runtime_config_proposals"
    FOR EACH STATEMENT EXECUTE FUNCTION "runtime_config_revisions_append_only"();`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "runtime_config_proposals" CASCADE;
  DROP INDEX "runtime_config_revisions_promoted_preview_revision_idx";
  ALTER TABLE "runtime_config_revisions" DROP COLUMN "audit";
  ALTER TABLE "runtime_config_revisions" DROP COLUMN "promoted_preview_revision";`)
}
