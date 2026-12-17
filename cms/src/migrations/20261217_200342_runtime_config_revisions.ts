import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "runtime_config_revisions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"revision" numeric,
  	"based_on" numeric NOT NULL,
  	"environment" varchar,
  	"reason" varchar NOT NULL,
  	"values" jsonb NOT NULL,
  	"published_by" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE UNIQUE INDEX "runtime_config_revisions_revision_idx" ON "runtime_config_revisions" USING btree ("revision");
  CREATE INDEX "runtime_config_revisions_updated_at_idx" ON "runtime_config_revisions" USING btree ("updated_at");
  CREATE INDEX "runtime_config_revisions_created_at_idx" ON "runtime_config_revisions" USING btree ("created_at");
  ALTER TABLE "runtime_config_revisions"
    ADD CONSTRAINT "runtime_config_revisions_published" CHECK ("revision" > 0 AND "based_on" = "revision" - 1 AND "environment" IN ('preview', 'mainnet'));
  CREATE FUNCTION "runtime_config_revisions_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'runtime_config_revisions is append-only';
    END;
  $$;
  CREATE TRIGGER "runtime_config_revisions_append_only" BEFORE UPDATE OR DELETE ON "runtime_config_revisions"
    FOR EACH ROW EXECUTE FUNCTION "runtime_config_revisions_append_only"();
  CREATE TRIGGER "runtime_config_revisions_no_truncate" BEFORE TRUNCATE ON "runtime_config_revisions"
    FOR EACH STATEMENT EXECUTE FUNCTION "runtime_config_revisions_append_only"();`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "runtime_config_revisions" CASCADE;
  DROP FUNCTION "runtime_config_revisions_append_only"();`)
}
