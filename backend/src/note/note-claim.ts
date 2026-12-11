import type { EntityManager } from 'typeorm';
import { OWNED_CLAIMS_FROM_SQL } from '../common/profile-owner';
import { drepAliases } from '../common/site-claim';
import { canonicalClaimDrep } from '../drep/claim-proof';
import type { Signature } from '../entities/signatures.entity';

export async function lockNoteClaim(
  manager: EntityManager,
  session: Pick<Signature, 'id' | 'stakeKey'>,
  target: { noteId: number } | { profile?: string },
) {
  let condition: string;
  let value: number | string[];
  let claimsFrom = OWNED_CLAIMS_FROM_SQL;
  if ('noteId' in target) {
    condition = 's."drepId" = (SELECT n."drepId" FROM note n WHERE n.id=$2)';
    value = target.noteId;
  } else if (target.profile !== undefined) {
    condition = 's.drep_bech32 = ANY($2::text[])';
    value = drepAliases(canonicalClaimDrep(target.profile));
  } else {
    // Old clients without a target may use only the claim already on their login record.
    claimsFrom = `FROM signature s WHERE s."stakeKey"=$1
      AND NULLIF(s.drep_bech32,'') IS NOT NULL AND NULLIF(s."voterId",'') IS NOT NULL`;
    condition = 's.id = $2';
    value = session.id;
  }
  const claims = await manager.query<{ drepId: number; drep_bech32: string }[]>(
    `SELECT s."drepId",s.drep_bech32 ${claimsFrom}
      AND ${condition} ORDER BY s.id FOR UPDATE OF s`,
    [session.stakeKey, value],
  );
  const [claim] = claims;
  return claim && claims.every((row) => row.drepId === claim.drepId)
    ? claim
    : undefined;
}
