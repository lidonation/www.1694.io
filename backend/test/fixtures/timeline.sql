CREATE TEMP TABLE dreps (drep_id text PRIMARY KEY,hex text,metadata jsonb);
      CREATE TEMP TABLE drep (id serial PRIMARY KEY,"createdAt" timestamptz,"updatedAt" timestamptz,"deletedAt" timestamptz);
      CREATE TEMP TABLE signature (id serial PRIMARY KEY,"drepId" int,"voterId" text,drep_bech32 text,"stakeKey" text,signature text,"signatureKey" text,"lastSignedIn" timestamptz,type text);
      CREATE TEMP TABLE drep_delegators (drep_id text,stake_address text,updated_at timestamptz);
      CREATE TEMP TABLE note (id int,"drepId" int,title text,content text,visibility text,"createdAt" timestamptz,"updatedAt" timestamptz,"deletedAt" timestamptz);
      CREATE TEMP TABLE proposals (id text,tx_hash text,governance_type text,expiration_epoch int,ratified_epoch int,enacted_epoch int,dropped_epoch int,expired_epoch int,governance_description jsonb);
      CREATE TEMP TABLE proposal_metadata (proposal_id text,hash text,json_metadata jsonb);
      CREATE TEMP TABLE proposal_votes (id bigserial,proposal_id text,voter text,voter_role text,vote text,block_time timestamptz,tx_hash text,vote_epoch int,block_slot bigint,tx_index int,anchor_url text,anchor_hash text,voting_power_lovelace bigint);
      CREATE TEMP TABLE drep_site_event (id bigserial,event_key text UNIQUE,event_type text,profile_id int,drep_id text,actor_signature_id int,actor_stake_key text,controller_id text,occurred_at timestamptz,source text,evidence_ref text);
      CREATE TEMP TABLE drep_timeline_event (id bigserial,event_type text,timestamp timestamptz,epoch int,slot bigint,tx_hash text,drep_id text,stake_address text,previous_drep text,metadata jsonb);
      CREATE TEMP TABLE drep_epoch_stake (drep_id text,epoch_no int,amount_lovelace bigint);
      CREATE TEMP TABLE sync_state (key text,updated_at timestamptz,last_processed_id bigint);

CREATE TEMP TABLE timeline_event_gap (event_id bigint,reason text);
