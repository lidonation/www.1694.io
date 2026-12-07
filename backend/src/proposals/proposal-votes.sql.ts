import type { ProposalVotesQuery } from './proposal-votes.schemas';

/**
 * One page of an action's votes. $1 holds each DRep and pool's latest vote and
 * $2 each seated committee member with its latest vote, both read from the
 * gateway; names come from the app's DRep, pool and committee name tables.
 */
export function proposalVotesSql(sort: ProposalVotesQuery['sort']): string {
  let order = 'power DESC NULLS LAST, voter ASC';
  if (sort === 'newest') order = 'block_time DESC NULLS LAST, voter ASC';
  if (sort === 'oldest') order = 'block_time ASC NULLS LAST, voter ASC';
  const vote = `voter text,voter_hash text,voter_role text,vote text,block_time timestamptz,vote_epoch integer,
    tx_hash text,anchor_url text,anchor_hash text,power numeric,power_epoch integer,script boolean,replaced jsonb`;
  return `WITH latest AS (
    SELECT * FROM jsonb_to_recordset($1::jsonb) AS v(${vote})
  ), dreps_by_hash AS (
    SELECT DISTINCT ON (right(lower(d.hex),56)) right(lower(d.hex),56) AS hash,d.metadata
    FROM dreps d WHERE length(d.hex) >= 56 AND right(lower(d.hex),56) IN (SELECT voter_hash FROM latest)
    ORDER BY right(lower(d.hex),56), d.metadata IS NULL
  ), named AS (
    SELECT v.*, CASE v.voter_role WHEN 'drep' THEN 'dreps' ELSE 'pools' END AS body,
      CASE WHEN v.voter_role='drep' THEN COALESCE(d.metadata->'json_metadata'->'body'->'givenName'->>'@value',d.metadata->'json_metadata'->'body'->>'givenName')
        ELSE pm.name END AS name,
      pm.ticker
    FROM latest v LEFT JOIN dreps_by_hash d ON v.voter_role='drep' AND d.hash=v.voter_hash
    LEFT JOIN governance_pool_metadata pm ON v.voter_role='spo' AND pm.pool_id=v.voter
    WHERE v.voter_role IN ('drep','spo')
  ), committee AS (
    SELECT m.voter,m.vote,m.block_time,m.vote_epoch,m.tx_hash,m.anchor_url,m.anchor_hash,NULL::numeric AS power,
      NULL::integer AS power_epoch,NULL::boolean AS script,m.replaced,'committee'::text AS body,
      (SELECT min(n.name) FROM committee_member_names n WHERE n.network=$3 AND n.cold_credential=m.voter
       AND $4::integer BETWEEN n.start_epoch AND n.end_epoch
       HAVING count(*)=1) AS name,
      NULL::text AS ticker
    FROM jsonb_to_recordset($2::jsonb) AS m(${vote})
  ), rows AS MATERIALIZED (
    SELECT voter,vote,block_time,vote_epoch,tx_hash,anchor_url,anchor_hash,power,power_epoch,script,replaced,body,name,ticker FROM named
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
        'votingPowerLovelace',p.power::text,'powerEpoch',CASE WHEN p.power IS NOT NULL THEN p.power_epoch END,
        'powerSource',CASE WHEN p.power IS NOT NULL THEN 'stored_vote' END,
        'epoch',p.vote_epoch,'date',p.block_time,'txHash',p.tx_hash,
        'rationale',CASE WHEN p.anchor_url IS NULL THEN NULL ELSE jsonb_build_object('url',p.anchor_url,'hash',p.anchor_hash) END,
        'replacedVote',p.replaced
      ) AS item FROM page p
    ) result),'[]'::jsonb) AS items`;
}
