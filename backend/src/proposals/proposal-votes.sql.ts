import type { ProposalVotesQuery } from './proposal-votes.schemas';

export function proposalVotesSql(sort: ProposalVotesQuery['sort']): string {
  let order = 'power DESC NULLS LAST, voter ASC';
  if (sort === 'newest') order = 'block_time DESC NULLS LAST, voter ASC';
  if (sort === 'oldest') order = 'block_time ASC NULLS LAST, voter ASC';
  return `WITH latest AS MATERIALIZED (
    SELECT DISTINCT ON (voter_role,voter) * FROM proposal_votes WHERE proposal_id=$1
    ORDER BY voter_role,voter,block_slot DESC NULLS LAST,tx_index DESC NULLS LAST,id DESC
  ), named AS (
    SELECT v.*, CASE v.voter_role WHEN 'drep' THEN 'dreps' ELSE 'pools' END AS body,
      CASE WHEN v.voter_role='drep' THEN COALESCE(d.metadata->'json_metadata'->'body'->'givenName'->>'@value',d.metadata->'json_metadata'->'body'->>'givenName')
        ELSE pm.name END AS name,
      CASE WHEN v.voter_role='drep' THEN d.has_script END AS script,
      pm.ticker, v.voting_power_lovelace AS power
    FROM latest v LEFT JOIN dreps d ON v.voter_role='drep' AND d.drep_id=v.voter
    LEFT JOIN governance_pool_metadata pm ON v.voter_role='spo' AND pm.pool_id=v.voter
    WHERE v.voter_role IN ('drep','spo')
  ), members AS (
    SELECT * FROM jsonb_to_recordset($2::jsonb) AS m(voter text, aliases jsonb)
  ), committee AS (
    SELECT v.id,v.proposal_id,v.tx_hash,v.cert_index,'constitutional_committee'::text AS voter_role,
      m.voter,v.vote,v.block_time,v.vote_epoch,v.block_slot,v.tx_index,v.anchor_url,v.anchor_hash,
      NULL::bigint AS voting_power_lovelace, 'committee'::text AS body,
      (SELECT min(n.name) FROM committee_member_names n WHERE n.network=$3 AND n.cold_credential=m.voter
       AND $4::integer BETWEEN n.start_epoch AND n.end_epoch
       HAVING count(*)=1) AS name,
      NULL::boolean AS script,NULL::text AS ticker,NULL::bigint AS power,
      v.voter AS vote_voter, ARRAY(SELECT jsonb_array_elements_text(m.aliases)) || m.voter AS history_voters
    FROM members m LEFT JOIN LATERAL (
      SELECT * FROM latest v WHERE v.voter_role='constitutional_committee'
       AND (v.voter=m.voter OR m.aliases ? v.voter)
      ORDER BY v.block_slot DESC NULLS LAST,v.tx_index DESC NULLS LAST,v.id DESC LIMIT 1
    ) v ON true
  ), rows AS MATERIALIZED (
    SELECT id,proposal_id,tx_hash,cert_index,voter_role,voter,vote,block_time,vote_epoch,block_slot,tx_index,anchor_url,anchor_hash,
      voting_power_lovelace,body,name,script,ticker,power,voter AS vote_voter,ARRAY[voter] AS history_voters FROM named
    UNION ALL SELECT * FROM committee
  ), filtered AS (
    SELECT * FROM rows WHERE body=$5 AND ($6::text IS NULL OR vote=$6)
      AND ($7::text='' OR strpos(lower(voter),lower($7))>0 OR strpos(lower(COALESCE(name,'')),lower($7))>0
        OR strpos(lower(COALESCE(ticker,'')),lower($7))>0)
  ), page AS (SELECT * FROM filtered ORDER BY ${order} LIMIT $8 OFFSET $9),
  counts AS (
    SELECT body, jsonb_build_object('yes',count(*) FILTER(WHERE vote='yes'),
      'no',count(*) FILTER(WHERE vote='no'),'abstain',count(*) FILTER(WHERE vote='abstain'),
      'didNotVote',count(*) FILTER(WHERE vote IS NULL)) AS value FROM rows GROUP BY body
  ) SELECT (SELECT count(*)::integer FROM filtered) AS total,
    COALESCE((SELECT jsonb_object_agg(body,value) FROM counts),'{}'::jsonb) AS counts,
    COALESCE((SELECT jsonb_agg(item ORDER BY ${order}) FROM (
      SELECT voter,power,block_time,jsonb_build_object(
        'voterId',p.voter,'name',NULLIF(p.name,''),'ticker',p.ticker,'isScript',p.script,'vote',p.vote,
        'votingPowerLovelace',p.power::text,'powerEpoch',CASE WHEN p.power IS NOT NULL THEN p.vote_epoch END,
        'powerSource',CASE WHEN p.power IS NOT NULL THEN 'stored_vote' END,
        'epoch',p.vote_epoch,'date',p.block_time,'txHash',p.tx_hash,
        'rationale',CASE WHEN p.anchor_url IS NULL THEN NULL ELSE jsonb_build_object('url',p.anchor_url,'hash',p.anchor_hash) END,
        'replacedVote',(SELECT jsonb_build_object('vote',h.vote,'epoch',h.vote_epoch) FROM proposal_vote_history h
          WHERE h.proposal_id=$1 AND h.voter=ANY(p.history_voters) AND h.voter_role=p.voter_role
            AND (h.block_slot,h.tx_index)<(p.block_slot,p.tx_index)
          ORDER BY h.block_slot DESC,h.tx_index DESC LIMIT 1)
      ) AS item FROM page p
    ) result),'[]'::jsonb) AS items`;
}
