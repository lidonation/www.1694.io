import type { MigrationInterface, QueryRunner } from 'typeorm';
import history from '../entity-registry/data/app-leaderboard-history-2026-12-20.json';

/**
 * #889: transactions and rank of every app on the cardano.org leaderboard, with the 30-day
 * snapshots its repository held on 29 December 2026. The daily `app-leaderboard` queue job
 * writes both tables: docs/specs/889-app-leaderboard.md.
 */
export class AppLeaderboard1798570800000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE app_leaderboard_snapshots (
        -- The period the figures cover.
        days smallint NOT NULL CHECK(days IN (30,365)),
        -- The date cardano.org gives its figures.
        generated_on date NOT NULL CHECK(isfinite(generated_on)),
        -- Who to credit for them.
        source text NOT NULL CHECK(length(btrim(source))>0),
        read_at timestamptz NOT NULL,
        PRIMARY KEY(days,generated_on)
      );
      CREATE TABLE app_leaderboard_figures (
        days smallint NOT NULL,
        generated_on date NOT NULL,
        -- What entity_work_items.ref holds for a leaderboard_app.
        label text NOT NULL CHECK(length(btrim(label))>0),
        name text NOT NULL CHECK(length(btrim(name))>0),
        transactions integer NOT NULL CHECK(transactions>0),
        rank integer NOT NULL CHECK(rank>0),
        PRIMARY KEY(days,generated_on,label),
        FOREIGN KEY(days,generated_on) REFERENCES app_leaderboard_snapshots ON DELETE CASCADE
      );
    `);
    const snapshots = JSON.stringify(history.snapshots);
    await r.query(
      `INSERT INTO app_leaderboard_snapshots(days,generated_on,source,read_at)
       SELECT 30,s."generatedOn",$2,$3 FROM jsonb_to_recordset($1::jsonb) s("generatedOn" date)`,
      [snapshots, history.source, history.readAt],
    );
    await r.query(
      `INSERT INTO app_leaderboard_figures(days,generated_on,label,name,transactions,rank)
       SELECT 30,s."generatedOn",a->>0,a->>1,(a->>2)::integer,(a->>3)::integer
       FROM jsonb_to_recordset($1::jsonb) s("generatedOn" date,apps jsonb)
       CROSS JOIN LATERAL jsonb_array_elements(s.apps) a`,
      [snapshots],
    );
  }

  async down(r: QueryRunner) {
    await r.query(
      'DROP TABLE app_leaderboard_figures,app_leaderboard_snapshots',
    );
  }
}
