import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DonationDonorNames1796420000000 implements MigrationInterface {
  async up(r: QueryRunner): Promise<void> {
    await r.query(`CREATE TABLE donation_donor_names (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      network text NOT NULL,
      epoch integer NOT NULL,
      kind text NOT NULL DEFAULT 'donation' CHECK (kind='donation'),
      reference text NOT NULL,
      stake_address text NOT NULL CHECK (length(btrim(stake_address))>0),
      drep_profile_id integer REFERENCES drep(id),
      entity_id text REFERENCES entities(id),
      method text NOT NULL CHECK (method IN ('signed_message','signed_message_offline')),
      proved_at timestamptz NOT NULL CHECK (isfinite(proved_at)),
      challenge_id text NOT NULL CHECK (length(btrim(challenge_id))>0),
      removed_at timestamptz CHECK (isfinite(removed_at)),
      removal_reason text CHECK (removal_reason IN ('removed_by_holder','replaced','claim_ended')),
      FOREIGN KEY (network,epoch,kind,reference) REFERENCES treasury_movements(network,epoch,kind,reference),
      CHECK (num_nonnulls(drep_profile_id,entity_id)=1),
      CHECK ((removed_at IS NULL AND removal_reason IS NULL) OR
        (removed_at IS NOT NULL AND removal_reason IS NOT NULL AND removed_at>=proved_at))
    );
    CREATE UNIQUE INDEX donation_donor_names_live_wallet
      ON donation_donor_names(network,reference,stake_address) WHERE removed_at IS NULL;
    CREATE INDEX donation_donor_names_live_drep ON donation_donor_names(drep_profile_id,stake_address)
      WHERE removed_at IS NULL AND drep_profile_id IS NOT NULL;
    CREATE INDEX donation_donor_names_live_entity ON donation_donor_names(entity_id)
      WHERE removed_at IS NULL AND entity_id IS NOT NULL;

    CREATE FUNCTION donation_donor_name_guard() RETURNS trigger LANGUAGE plpgsql AS $$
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
    END $$;
    CREATE TRIGGER donation_donor_name_guard BEFORE INSERT OR UPDATE ON donation_donor_names
      FOR EACH ROW EXECUTE FUNCTION donation_donor_name_guard();

    CREATE FUNCTION donation_donor_signature_ended() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF OLD."drepId" IS NOT NULL THEN
        PERFORM 1 FROM drep WHERE id=OLD."drepId" FOR UPDATE;
        UPDATE donation_donor_names n SET removed_at=clock_timestamp(),removal_reason='claim_ended'
          WHERE n.drep_profile_id=OLD."drepId" AND n.removed_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM signature s WHERE s."drepId"=n.drep_profile_id
            AND s."stakeKey"=n.stake_address AND NULLIF(s.drep_bech32,'') IS NOT NULL AND NULLIF(s."voterId",'') IS NOT NULL);
      END IF;
      RETURN NULL;
    END $$;
    -- Rewrites that leave the ownership columns unchanged (re-linking a signature) neither lock the profile nor scan names.
    CREATE TRIGGER donation_donor_signature_changed AFTER UPDATE OF "drepId","stakeKey",drep_bech32,"voterId" ON signature
      FOR EACH ROW WHEN (ROW(OLD."drepId",OLD."stakeKey",OLD.drep_bech32,OLD."voterId")
        IS DISTINCT FROM ROW(NEW."drepId",NEW."stakeKey",NEW.drep_bech32,NEW."voterId"))
      EXECUTE FUNCTION donation_donor_signature_ended();
    CREATE TRIGGER donation_donor_signature_deleted AFTER DELETE ON signature
      FOR EACH ROW EXECUTE FUNCTION donation_donor_signature_ended();

    CREATE FUNCTION donation_donor_profile_ended() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      UPDATE donation_donor_names SET removed_at=clock_timestamp(),removal_reason='claim_ended'
        WHERE drep_profile_id=NEW.id AND removed_at IS NULL;
      RETURN NULL;
    END $$;
    CREATE TRIGGER donation_donor_profile_ended AFTER UPDATE OF "deletedAt" ON drep
      FOR EACH ROW WHEN (OLD."deletedAt" IS NULL AND NEW."deletedAt" IS NOT NULL)
      EXECUTE FUNCTION donation_donor_profile_ended();

    CREATE FUNCTION donation_donor_entity_ended() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      UPDATE donation_donor_names SET removed_at=clock_timestamp(),removal_reason='claim_ended'
        WHERE entity_id=NEW.id AND removed_at IS NULL;
      RETURN NULL;
    END $$;
    CREATE TRIGGER donation_donor_entity_ended AFTER UPDATE OF approved_claim_count ON entities
      FOR EACH ROW WHEN (OLD.approved_claim_count>0 AND NEW.approved_claim_count=0)
      EXECUTE FUNCTION donation_donor_entity_ended();`);
  }

  async down(r: QueryRunner): Promise<void> {
    await r.query(`DROP TRIGGER donation_donor_entity_ended ON entities;
      DROP TRIGGER donation_donor_profile_ended ON drep;
      DROP TRIGGER donation_donor_signature_deleted ON signature;
      DROP TRIGGER donation_donor_signature_changed ON signature;
      DROP TABLE donation_donor_names;
      DROP FUNCTION donation_donor_entity_ended();
      DROP FUNCTION donation_donor_profile_ended();
      DROP FUNCTION donation_donor_signature_ended();
      DROP FUNCTION donation_donor_name_guard();`);
  }
}
