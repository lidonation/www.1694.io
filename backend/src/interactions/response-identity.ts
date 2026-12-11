import type { EntityManager } from 'typeorm';
export type ResponseIdentity = {
  isAuthor: boolean;
  claimedProfile: { id: number; voterId: string } | null;
};
export async function responseIdentities(
  db: EntityManager,
  stakeKeys: string[],
  authorId: number,
): Promise<Map<string, ResponseIdentity>> {
  if (!stakeKeys.length) return new Map();
  const rows = await db.query<
    {
      stakeKey: string;
      id: number | null;
      voterId: string | null;
      isAuthor: boolean;
    }[]
  >(
    `
 SELECT keys."stakeKey",claim.id,claim."voterId",EXISTS(SELECT 1 FROM signature a WHERE a.id=$2 AND a."stakeKey"=keys."stakeKey") AS "isAuthor"
 FROM unnest($1::text[]) AS keys("stakeKey")
 LEFT JOIN LATERAL (
 SELECT s."drepId" AS id,s."voterId" FROM signature s JOIN drep d ON d.id=s."drepId" AND d."deletedAt" IS NULL
 WHERE s."stakeKey"=keys."stakeKey" AND NULLIF(s.drep_bech32,'') IS NOT NULL AND NULLIF(s."voterId",'') IS NOT NULL
 ORDER BY s."drepId",s.id LIMIT 1
 ) claim ON true`,
    [stakeKeys, authorId],
  );
  return new Map(
    rows.map((row) => [
      row.stakeKey,
      {
        isAuthor: row.isAuthor,
        claimedProfile:
          row.id && row.voterId ? { id: row.id, voterId: row.voterId } : null,
      },
    ]),
  );
}
