import type { MigrationInterface, QueryRunner } from 'typeorm';
import kinds from '../kinds-of-work/data/kinds-of-work-2027-01-01.json';
import { loadKindsOfWork } from '../kinds-of-work/kinds-of-work.loader';

/** #941: the kind of work of each tracked project and open request, and who confirmed it. */
export class KindsOfWork1798855200000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE treasury_kinds_of_work (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        network text NOT NULL CHECK(network IN ('mainnet','preview','preprod')),
        subject text NOT NULL CHECK(subject IN ('project','action','proposal')),
        instance_id text CHECK(instance_id ~ '^[a-f0-9]{56}$'),
        -- A project ID, or the funding output of a project without one; an action reference; or a proposal ID.
        ref text NOT NULL CHECK(length(btrim(ref))>0),
        kind text NOT NULL CHECK(kind IN ('core-protocol','developer-tools','wallets-apps','research',
          'governance','community-events','markets','grant-programmes','other')),
        note text NOT NULL CHECK(length(btrim(note))>0),
        -- The dated file it came from. Null for a decision in the review area.
        file text CHECK(file ~ '^[a-z0-9-]+-[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
        reviewer text CHECK(length(btrim(reviewer))>0),
        reviewed_on date CHECK(isfinite(reviewed_on)),
        added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        CHECK((subject='project')=(instance_id IS NOT NULL)),
        CHECK(subject<>'action' OR ref ~ '^[a-f0-9]{64}#(0|[1-9][0-9]*)$'),
        -- A row without a reviewer is a suggestion and is never published.
        CHECK((reviewer IS NULL)=(reviewed_on IS NULL)),
        CONSTRAINT kind_of_work_not_a_test CHECK(subject<>'project' OR ref NOT IN ('EX-000-01','EX-000-02','12345'))
      );
      -- The newest reviewed row is the public kind. The earlier ones are its history.
      CREATE INDEX treasury_kinds_of_work_ref ON treasury_kinds_of_work(network,subject,ref,id);
      CREATE UNIQUE INDEX treasury_kinds_of_work_once_per_file
        ON treasury_kinds_of_work(network,subject,COALESCE(instance_id,''),ref,file);
      CREATE TRIGGER treasury_kinds_of_work_append_only
        BEFORE UPDATE OR DELETE OR TRUNCATE ON treasury_kinds_of_work
        FOR EACH STATEMENT EXECUTE FUNCTION entity_append_only();
    `);
    await loadKindsOfWork(r, 'kinds-of-work-2027-01-01', kinds);
  }

  async down(r: QueryRunner) {
    await r.query('DROP TABLE treasury_kinds_of_work');
  }
}
