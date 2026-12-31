import type { MigrationInterface, QueryRunner } from 'typeorm';
import purposes from '../treasury-matches/data/early-treasury-purposes-2026-12-31.json';
import { loadPaymentLabels } from '../treasury-matches/payment-labels.loader';

/** #924: what each treasury payment before governance was for, with its sources and who checked it. */
export class TreasuryPaymentLabels1798707600000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE treasury_payment_labels (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        network text NOT NULL CHECK(network IN ('mainnet','preview','preprod')),
        entry_id text NOT NULL CHECK(entry_id ~ '^mir-(treasury|reserves)-[1-9][0-9]*-(transfer|round)$'),
        pot text NOT NULL GENERATED ALWAYS AS (split_part(entry_id,'-',2)) STORED,
        epoch int NOT NULL GENERATED ALWAYS AS (split_part(entry_id,'-',3)::int) STORED,
        kind text NOT NULL GENERATED ALWAYS AS (split_part(entry_id,'-',4)) STORED,
        file text NOT NULL CHECK(file ~ '^[a-z0-9-]+-[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
        purpose text CHECK(length(btrim(purpose))>0),
        catalyst_funds int[] NOT NULL DEFAULT '{}' CHECK(0 < ALL(catalyst_funds) AND array_position(catalyst_funds,NULL) IS NULL),
        entity_id text REFERENCES entities(id),
        sources jsonb NOT NULL CHECK(jsonb_typeof(sources)='array'),
        read_on date NOT NULL CHECK(isfinite(read_on)),
        reviewer text CHECK(length(btrim(reviewer))>0),
        reviewed_on date CHECK(isfinite(reviewed_on)),
        confirmed boolean NOT NULL GENERATED ALWAYS AS (reviewer IS NOT NULL) STORED,
        loaded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        CHECK((reviewer IS NULL)=(reviewed_on IS NULL)),
        CHECK(reviewed_on>=read_on),
        CONSTRAINT treasury_label_has_source
          CHECK((purpose IS NULL AND reviewer IS NULL) OR jsonb_array_length(sources)>0),
        CONSTRAINT treasury_label_sources_are_links
          CHECK(jsonb_array_length(sources)=jsonb_array_length(jsonb_path_query_array(sources,
            '$[*] ? (@.url starts with "https://" && @.supports like_regex "[^ ]")'))),
        CHECK(purpose IS NOT NULL OR (entity_id IS NULL AND catalyst_funds='{}')),
        -- The newest row of an entry is its label. The earlier ones are its history.
        CONSTRAINT treasury_label_once_per_file UNIQUE(network,entry_id,file)
      );
      CREATE TRIGGER treasury_payment_labels_append_only
        BEFORE UPDATE OR DELETE OR TRUNCATE ON treasury_payment_labels
        FOR EACH STATEMENT EXECUTE FUNCTION entity_append_only();
    `);
    await loadPaymentLabels(r, 'early-treasury-purposes-2026-12-31', purposes);
  }

  async down(r: QueryRunner) {
    await r.query('DROP TABLE treasury_payment_labels');
  }
}
