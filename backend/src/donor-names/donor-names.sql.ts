/** Current names only. DRep ownership remains ownedProfileIds(), not the indexed is_claimed flag. */
export const donorSourcesSql = `WITH sources AS (
  SELECT p.id AS drep_profile_id,NULL::text AS entity_id,s.drep_bech32 AS id,
    COALESCE(NULLIF(COALESCE(
      d.metadata->'json_metadata'->'body'->'givenName'->>'@value',
      CASE WHEN jsonb_typeof(d.metadata->'json_metadata'->'body'->'givenName')='string'
        THEN d.metadata->'json_metadata'->'body'->>'givenName' END),'') ,s.drep_bech32) AS name
  FROM drep p
  JOIN LATERAL (SELECT drep_bech32 FROM signature WHERE "drepId"=p.id
    AND NULLIF(drep_bech32,'') IS NOT NULL AND NULLIF("voterId",'') IS NOT NULL ORDER BY id LIMIT 1) s ON true
  LEFT JOIN dreps d ON d.drep_id=s.drep_bech32
  WHERE p."deletedAt" IS NULL
  UNION ALL
  SELECT NULL::integer,e.id,e.id,COALESCE(d.value#>>'{}',e.slug)
  FROM entities e LEFT JOIN entity_details d ON d.entity_id=e.id AND d.field='name'
  WHERE e.approved_claim_count>0
)`;

export const myDonationsSql = `${donorSourcesSql}
SELECT m.reference,m.tx_hash AS transaction,m.amount::text,m.occurred_at AS date,m.epoch,
  (SELECT count(DISTINCT COALESCE(a->>'stake_address',a->>'address'))::int
    FROM jsonb_array_elements(m.paying_addresses) a
    WHERE COALESCE(a->>'stake_address',a->>'address')<>$2) AS "otherWallets",
  n.proved_at AS "provedAt",n.method,s.drep_profile_id AS "drepProfileId",s.entity_id AS "entityId",s.id,s.name,e.slug
FROM treasury_movements m
LEFT JOIN donation_donor_names n ON n.network=m.network AND n.epoch=m.epoch AND n.reference=m.reference
  AND n.stake_address=$2 AND n.removed_at IS NULL
LEFT JOIN sources s ON s.drep_profile_id=n.drep_profile_id OR s.entity_id=n.entity_id
LEFT JOIN entities e ON e.id=s.entity_id
WHERE m.network=$1 AND m.kind='donation'
  AND EXISTS(SELECT 1 FROM jsonb_array_elements(m.paying_addresses) a WHERE a->>'stake_address'=$2)
ORDER BY m.occurred_at DESC,m.reference`;
