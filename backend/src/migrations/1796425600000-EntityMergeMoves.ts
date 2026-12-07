import type { MigrationInterface, QueryRunner } from 'typeorm';

/** The donor-name guard of migration 1796420000000, before a merge could move a name. */
const ORIGINAL_DONOR_GUARD = `CREATE OR REPLACE FUNCTION donation_donor_name_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP='UPDATE' THEN
        IF ROW(NEW.id,NEW.network,NEW.epoch,NEW.kind,NEW.reference,NEW.stake_address,
            NEW.drep_profile_id,NEW.entity_id,NEW.method,NEW.proved_at,NEW.challenge_id)
          IS DISTINCT FROM ROW(OLD.id,OLD.network,OLD.epoch,OLD.kind,OLD.reference,OLD.stake_address,
            OLD.drep_profile_id,OLD.entity_id,OLD.method,OLD.proved_at,OLD.challenge_id)
          OR OLD.removed_at IS NOT NULL OR NEW.removed_at IS NULL THEN
          RAISE EXCEPTION 'Donor name provenance is immutable; only a live name may be ended';
        END IF;
        RETURN NEW;
      END IF;
      IF NEW.removed_at IS NOT NULL OR NEW.removal_reason IS NOT NULL
        -- Allow small app/database clock skew; a proof is stamped by the app when it is verified.
        OR NEW.proved_at>clock_timestamp()+interval '1 minute' THEN
        RAISE EXCEPTION 'A donor name requires a live, already-proved record';
      END IF;
      -- Clamp skew-tolerated stamps so an immediate removal still satisfies removed_at>=proved_at.
      NEW.proved_at:=LEAST(NEW.proved_at,clock_timestamp());
      PERFORM 1 FROM treasury_movements m WHERE m.network=NEW.network AND m.epoch=NEW.epoch
        AND m.kind='donation' AND m.reference=NEW.reference
        AND EXISTS (SELECT 1 FROM jsonb_array_elements(m.paying_addresses) a WHERE a->>'stake_address'=NEW.stake_address)
        FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Stake address did not pay this donation'; END IF;
      IF NEW.drep_profile_id IS NOT NULL THEN
        -- Serialize proof insertion with ownership ending. The predicate matches ownedProfileIds().
        PERFORM 1 FROM drep WHERE id=NEW.drep_profile_id AND "deletedAt" IS NULL FOR UPDATE;
        IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM signature s WHERE s."drepId"=NEW.drep_profile_id
          AND s."stakeKey"=NEW.stake_address AND NULLIF(s.drep_bech32,'') IS NOT NULL AND NULLIF(s."voterId",'') IS NOT NULL) THEN
          RAISE EXCEPTION 'DRep profile claim is not held by this stake address';
        END IF;
      ELSIF NEW.entity_id IS NOT NULL THEN
        PERFORM 1 FROM entities WHERE id=NEW.entity_id AND approved_claim_count>0 FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Entity claim has ended or does not exist'; END IF;
      END IF;
      RETURN NEW;
    END $$;`;

/** The same guard; an UPDATE may also move a name along a recorded merge, and nothing else. */
const MERGE_DONOR_GUARD = `CREATE OR REPLACE FUNCTION donation_donor_name_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP='UPDATE' THEN
        -- A merge moves a name, ended or live, to the entry that stays and changes nothing else.
        IF NEW.entity_id IS DISTINCT FROM OLD.entity_id THEN
          IF (to_jsonb(NEW)-'entity_id') IS DISTINCT FROM (to_jsonb(OLD)-'entity_id')
            OR NOT EXISTS (SELECT 1 FROM entity_merges WHERE entity_id=OLD.entity_id AND into_entity_id=NEW.entity_id) THEN
            RAISE EXCEPTION 'Donor name provenance is immutable; only a live name may be ended';
          END IF;
          RETURN NEW;
        END IF;
        IF ROW(NEW.id,NEW.network,NEW.epoch,NEW.kind,NEW.reference,NEW.stake_address,
            NEW.drep_profile_id,NEW.entity_id,NEW.method,NEW.proved_at,NEW.challenge_id)
          IS DISTINCT FROM ROW(OLD.id,OLD.network,OLD.epoch,OLD.kind,OLD.reference,OLD.stake_address,
            OLD.drep_profile_id,OLD.entity_id,OLD.method,OLD.proved_at,OLD.challenge_id)
          OR OLD.removed_at IS NOT NULL OR NEW.removed_at IS NULL THEN
          RAISE EXCEPTION 'Donor name provenance is immutable; only a live name may be ended';
        END IF;
        RETURN NEW;
      END IF;
      IF NEW.removed_at IS NOT NULL OR NEW.removal_reason IS NOT NULL
        -- Allow small app/database clock skew; a proof is stamped by the app when it is verified.
        OR NEW.proved_at>clock_timestamp()+interval '1 minute' THEN
        RAISE EXCEPTION 'A donor name requires a live, already-proved record';
      END IF;
      -- Clamp skew-tolerated stamps so an immediate removal still satisfies removed_at>=proved_at.
      NEW.proved_at:=LEAST(NEW.proved_at,clock_timestamp());
      PERFORM 1 FROM treasury_movements m WHERE m.network=NEW.network AND m.epoch=NEW.epoch
        AND m.kind='donation' AND m.reference=NEW.reference
        AND EXISTS (SELECT 1 FROM jsonb_array_elements(m.paying_addresses) a WHERE a->>'stake_address'=NEW.stake_address)
        FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Stake address did not pay this donation'; END IF;
      IF NEW.drep_profile_id IS NOT NULL THEN
        -- Serialize proof insertion with ownership ending. The predicate matches ownedProfileIds().
        PERFORM 1 FROM drep WHERE id=NEW.drep_profile_id AND "deletedAt" IS NULL FOR UPDATE;
        IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM signature s WHERE s."drepId"=NEW.drep_profile_id
          AND s."stakeKey"=NEW.stake_address AND NULLIF(s.drep_bech32,'') IS NOT NULL AND NULLIF(s."voterId",'') IS NOT NULL) THEN
          RAISE EXCEPTION 'DRep profile claim is not held by this stake address';
        END IF;
      ELSIF NEW.entity_id IS NOT NULL THEN
        PERFORM 1 FROM entities WHERE id=NEW.entity_id AND approved_claim_count>0 FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Entity claim has ended or does not exist'; END IF;
      END IF;
      RETURN NEW;
    END $$;`;

/** Every table a merge moves rows out of: none gains a row for an entry once it is merged. */
const MOVED_TABLES = [
  'entity_untied_actions',
  'entity_governance_actions',
  'entity_proposals',
  'entity_groups',
  'entity_dreps',
  'entity_claim_codes',
  'entity_claims',
  'entity_tie_requests',
  'entity_wallet_link_attempts',
  'entity_wallet_links',
  'entity_detail_changes',
  'entity_logos',
  'entity_disputes',
  'entity_figures',
  'donation_donor_names',
];

/**
 * #621: what a merge moves out of an append-only table. Entity-supplied figures and donor
 * names may change only their entity, and only to the entry a recorded merge names.
 */
export class EntityMergeMoves1796425600000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE FUNCTION entity_follow_merge() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (to_jsonb(NEW)-'entity_id') IS DISTINCT FROM (to_jsonb(OLD)-'entity_id')
          OR NOT EXISTS (SELECT 1 FROM entity_merges WHERE entity_id=OLD.entity_id AND into_entity_id=NEW.entity_id) THEN
          RAISE EXCEPTION 'Entity record/slug is append-only';
        END IF;
        RETURN NEW;
      END $$;
      DROP TRIGGER entity_figures_append_only ON entity_figures;
      CREATE TRIGGER entity_figures_append_only BEFORE DELETE OR TRUNCATE ON entity_figures
        FOR EACH STATEMENT EXECUTE FUNCTION entity_append_only();
      CREATE TRIGGER entity_figures_follow_merge BEFORE UPDATE ON entity_figures
        FOR EACH ROW EXECUTE FUNCTION entity_follow_merge();
    `);
    await r.query(MERGE_DONOR_GUARD);
    for (const table of MOVED_TABLES)
      await r.query(`CREATE TRIGGER ${table}_not_merged BEFORE INSERT ON ${table}
        FOR EACH ROW EXECUTE FUNCTION entity_not_merged()`);
  }

  async down(r: QueryRunner) {
    for (const table of MOVED_TABLES)
      await r.query(`DROP TRIGGER ${table}_not_merged ON ${table}`);
    await r.query(ORIGINAL_DONOR_GUARD);
    await r.query(`
      DROP TRIGGER entity_figures_follow_merge ON entity_figures;
      DROP TRIGGER entity_figures_append_only ON entity_figures;
      CREATE TRIGGER entity_figures_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON entity_figures
        FOR EACH STATEMENT EXECUTE FUNCTION entity_append_only();
      DROP FUNCTION entity_follow_merge();
    `);
  }
}
