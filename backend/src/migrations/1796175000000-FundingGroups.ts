import type { MigrationInterface, QueryRunner } from 'typeorm';
import catalogue from '../funding-groups/data/catalogue.json';

// Frozen load: later changes to the seed helper or runtime schema must not change what this
// historical migration writes. funding-groups.migration.spec.ts pins the catalogue bytes and
// proves the raw rows equal a validated seed import.
export class FundingGroups1796175000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE funding_groups (
        slug text PRIMARY KEY, position integer NOT NULL CHECK(position>=0), record jsonb NOT NULL,
        CONSTRAINT funding_group_slug CHECK(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
        CONSTRAINT funding_group_position UNIQUE(position) DEFERRABLE INITIALLY DEFERRED
      );
      CREATE TABLE funding_cycles (
        group_slug text NOT NULL REFERENCES funding_groups(slug), slug text NOT NULL,
        position integer NOT NULL CHECK(position>=0), start_date date NOT NULL, end_date date NOT NULL,
        record jsonb NOT NULL, PRIMARY KEY(group_slug,slug),
        CONSTRAINT funding_cycle_slug CHECK(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
        CONSTRAINT funding_cycle_dates CHECK(isfinite(start_date) AND isfinite(end_date) AND start_date<=end_date),
        CONSTRAINT funding_cycle_position UNIQUE(group_slug,position) DEFERRABLE INITIALLY DEFERRED
      );
      CREATE TABLE funding_cycle_actions (
        group_slug text NOT NULL, cycle_slug text NOT NULL, action_id text NOT NULL,
        mark text NOT NULL CHECK(mark IN ('verified','reported','derived','matched','unknown')),
        source text NOT NULL, read_at date NOT NULL,
        PRIMARY KEY(group_slug,cycle_slug,action_id),
        FOREIGN KEY(group_slug,cycle_slug) REFERENCES funding_cycles(group_slug,slug) ON DELETE CASCADE,
        CONSTRAINT funding_action_id CHECK(action_id ~ '^[a-f0-9]{64}#[0-9]+$')
      );
      CREATE INDEX funding_action_lookup ON funding_cycle_actions(action_id);
    `);
    const data = JSON.stringify(catalogue);
    await r.query(
      `INSERT INTO funding_groups(slug,position,record)
       SELECT g->>'slug', (g->>'position')::int, g - 'slug' - 'position'
       FROM jsonb_array_elements($1::jsonb->'groups') g`,
      [data],
    );
    await r.query(
      `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record)
       SELECT c->>'groupSlug', c->>'slug', (c->>'position')::int, (c->>'startDate')::date,
         (c->>'endDate')::date, c - 'groupSlug' - 'slug' - 'position' - 'startDate' - 'endDate' - 'actions'
       FROM jsonb_array_elements($1::jsonb->'cycles') c`,
      [data],
    );
    await r.query(
      `INSERT INTO funding_cycle_actions(group_slug,cycle_slug,action_id,mark,source,read_at)
       SELECT c->>'groupSlug', c->>'slug', a->>'id', a->>'mark', a->>'source', (a->>'readAt')::date
       FROM jsonb_array_elements($1::jsonb->'cycles') c, jsonb_array_elements(c->'actions') a`,
      [data],
    );
  }
  async down(r: QueryRunner) {
    await r.query(
      'DROP TABLE funding_cycle_actions; DROP TABLE funding_cycles; DROP TABLE funding_groups',
    );
  }
}
