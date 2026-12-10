import type { ProposalVotesQuery } from './proposal-votes.schemas';

/**
 * One page of an action's committee rows. $1 holds each seated member with its
 * latest gateway vote, or none; names come from the app's committee name table,
 * which is not on chain, so the committee tab is filtered and paged here.
 */
export function committeeVotesSql(sort: ProposalVotesQuery['sort']): string {
  let order = 'voter ASC';
  if (sort === 'newest') order = 'block_time DESC NULLS LAST, voter ASC';
  if (sort === 'oldest') order = 'block_time ASC NULLS LAST, voter ASC';
  return `WITH rows AS MATERIALIZED (
    SELECT m.*,
      (SELECT min(n.name) FROM committee_member_names n WHERE n.network=$2 AND n.cold_credential=m.voter
       AND $3::integer BETWEEN n.start_epoch AND n.end_epoch
       HAVING count(*)=1) AS name
    FROM jsonb_to_recordset($1::jsonb) AS m(voter text,vote text,block_time timestamptz,vote_epoch integer,
      tx_hash text,anchor_url text,anchor_hash text,replaced jsonb)
  ), filtered AS (
    SELECT * FROM rows WHERE ($4::text IS NULL OR vote=$4)
      AND ($5::text='' OR strpos(lower(voter),lower($5))>0 OR strpos(lower(COALESCE(name,'')),lower($5))>0)
  ), page AS (SELECT * FROM filtered ORDER BY ${order} LIMIT $6 OFFSET $7)
  SELECT (SELECT count(*)::integer FROM filtered) AS total,
    COALESCE((SELECT jsonb_agg(item ORDER BY ${order}) FROM (
      SELECT voter,block_time,jsonb_build_object(
        'voterId',p.voter,'name',NULLIF(p.name,''),'ticker',NULL,'isScript',NULL,'vote',p.vote,
        'votingPowerLovelace',NULL,'powerEpoch',NULL,'powerSource',NULL,
        'epoch',p.vote_epoch,'date',p.block_time,'txHash',p.tx_hash,
        'rationale',CASE WHEN p.anchor_url IS NULL THEN NULL ELSE jsonb_build_object('url',p.anchor_url,'hash',p.anchor_hash) END,
        'replacedVote',p.replaced
      ) AS item FROM page p
    ) result),'[]'::jsonb) AS items`;
}
