import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_site_display_notice_target" AS ENUM('help', 'cip1694');
  CREATE TYPE "public"."enum_site_display_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__site_display_v_version_notice_target" AS ENUM('help', 'cip1694');
  CREATE TYPE "public"."enum__site_display_v_version_status" AS ENUM('draft', 'published');
  CREATE TABLE "payload_locked_documents" (
    "id" serial PRIMARY KEY NOT NULL,
    "global_slug" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE "payload_locked_documents_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "staff_id" integer
  );

  CREATE TABLE "site_display" (
    "id" serial PRIMARY KEY NOT NULL,
    "notice_enabled" boolean DEFAULT false,
    "starts_at" timestamp(3) with time zone,
    "ends_at" timestamp(3) with time zone,
    "notice_target" "enum_site_display_notice_target",
    "copy_en_message" varchar,
    "copy_en_link_label" varchar,
    "copy_de_message" varchar,
    "copy_de_link_label" varchar,
    "copy_ja_message" varchar,
    "copy_ja_link_label" varchar,
    "copy_sw_message" varchar,
    "copy_sw_link_label" varchar,
    "copy_zh_message" varchar,
    "copy_zh_link_label" varchar,
    "copy_vi_message" varchar,
    "copy_vi_link_label" varchar,
    "footer_links_cardano" varchar,
    "footer_links_intersect" varchar,
    "footer_links_catalyst_explorer" varchar,
    "footer_links_lido_nation" varchar,
    "footer_links_source_code" varchar,
    "footer_links_support" varchar,
    "_status" "enum_site_display_status" DEFAULT 'draft',
    "updated_at" timestamp(3) with time zone,
    "created_at" timestamp(3) with time zone
  );

  CREATE TABLE "_site_display_v" (
    "id" serial PRIMARY KEY NOT NULL,
    "version_notice_enabled" boolean DEFAULT false,
    "version_starts_at" timestamp(3) with time zone,
    "version_ends_at" timestamp(3) with time zone,
    "version_notice_target" "enum__site_display_v_version_notice_target",
    "version_copy_en_message" varchar,
    "version_copy_en_link_label" varchar,
    "version_copy_de_message" varchar,
    "version_copy_de_link_label" varchar,
    "version_copy_ja_message" varchar,
    "version_copy_ja_link_label" varchar,
    "version_copy_sw_message" varchar,
    "version_copy_sw_link_label" varchar,
    "version_copy_zh_message" varchar,
    "version_copy_zh_link_label" varchar,
    "version_copy_vi_message" varchar,
    "version_copy_vi_link_label" varchar,
    "version_footer_links_cardano" varchar,
    "version_footer_links_intersect" varchar,
    "version_footer_links_catalyst_explorer" varchar,
    "version_footer_links_lido_nation" varchar,
    "version_footer_links_source_code" varchar,
    "version_footer_links_support" varchar,
    "version__status" "enum__site_display_v_version_status" DEFAULT 'draft',
    "version_updated_at" timestamp(3) with time zone,
    "version_created_at" timestamp(3) with time zone,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "latest" boolean
  );

  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."payload_locked_documents"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_staff_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_global_slug_idx" ON "payload_locked_documents" USING btree ("global_slug");
  CREATE INDEX "payload_locked_documents_updated_at_idx" ON "payload_locked_documents" USING btree ("updated_at");
  CREATE INDEX "payload_locked_documents_created_at_idx" ON "payload_locked_documents" USING btree ("created_at");
  CREATE INDEX "payload_locked_documents_rels_order_idx" ON "payload_locked_documents_rels" USING btree ("order");
  CREATE INDEX "payload_locked_documents_rels_parent_idx" ON "payload_locked_documents_rels" USING btree ("parent_id");
  CREATE INDEX "payload_locked_documents_rels_path_idx" ON "payload_locked_documents_rels" USING btree ("path");
  CREATE INDEX "payload_locked_documents_rels_staff_id_idx" ON "payload_locked_documents_rels" USING btree ("staff_id");
  CREATE INDEX "site_display__status_idx" ON "site_display" USING btree ("_status");
  CREATE INDEX "_site_display_v_version_version__status_idx" ON "_site_display_v" USING btree ("version__status");
  CREATE INDEX "_site_display_v_created_at_idx" ON "_site_display_v" USING btree ("created_at");
  CREATE INDEX "_site_display_v_updated_at_idx" ON "_site_display_v" USING btree ("updated_at");
  CREATE INDEX "_site_display_v_latest_idx" ON "_site_display_v" USING btree ("latest");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "payload_locked_documents" CASCADE;
  DROP TABLE "payload_locked_documents_rels" CASCADE;
  DROP TABLE "site_display" CASCADE;
  DROP TABLE "_site_display_v" CASCADE;
  DROP TYPE "public"."enum_site_display_notice_target";
  DROP TYPE "public"."enum_site_display_status";
  DROP TYPE "public"."enum__site_display_v_version_notice_target";
  DROP TYPE "public"."enum__site_display_v_version_status";`)
}
