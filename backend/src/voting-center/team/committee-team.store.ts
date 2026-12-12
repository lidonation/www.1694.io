import type { EntityManager } from 'typeorm';
import type { TeamIdentity } from './team-storage.contract';
import type { CommitteeChainSnapshot } from './committee-team.contract';
import { reconcileCommitteeTeam } from './committee-team';
import type { TeamDraft, TeamRole } from './team-draft';
const scope = 'network=$1 AND role=$2 AND credential=$3';
/** Caller holds the team lock. Pending/submitted transactions cannot be revoked; only collecting sessions are invalidated. */
export async function persistCommitteeReconciliation(
  manager: EntityManager,
  team: TeamIdentity,
  chain: CommitteeChainSnapshot,
) {
  const keys = [team.network, team.role, team.credential];
  const [row] = await manager.query<{ hot_credential: string | null }[]>(
    `SELECT hot_credential FROM voting_center_team WHERE ${scope} FOR UPDATE`,
    keys,
  );
  if (!row) return;
  const members = await manager.query<
    { subject: string; roles: TeamRole[]; keys: string[] }[]
  >(
    `SELECT m.subject,m.roles,ARRAY(SELECT key_hash FROM voting_center_team_signer s WHERE s.network=m.network AND s.role=m.role AND s.credential=m.credential AND s.subject=m.subject) AS keys FROM voting_center_team_member m WHERE ${scope}`,
    keys,
  );
  const drafts = await manager.query<{ action: string; snapshot: TeamDraft }[]>(
    `SELECT d.action,d.snapshot FROM voting_center_team_draft d WHERE ${scope} AND EXISTS(SELECT 1 FROM voting_center_team_signing s WHERE s.network=d.network AND s.role=d.role AND s.credential=d.credential AND s.action=d.action AND s.tx_id=d.snapshot->>'signingTxId' AND s.state='collecting')`,
    keys,
  );
  const reconciled = reconcileCommitteeTeam(
    {
      network: team.network,
      coldCredential: team.credential,
      hotCredential: row.hot_credential,
      members: members.map((m) => ({
        id: m.subject,
        roles: m.roles.filter(
          (r): r is Exclude<TeamRole, 'signer'> => r !== 'signer',
        ),
        provenSignerKeyHashes: m.keys,
      })),
      drafts: Object.fromEntries(drafts.map((d) => [d.action, d.snapshot])),
    },
    chain,
  );
  await manager.query(
    `DELETE FROM voting_center_team_signer WHERE ${scope} AND NOT(key_hash=ANY($4::text[]))`,
    [...keys, chain.signerKeyHashes],
  );
  for (const member of reconciled.team.members)
    await manager.query(
      `UPDATE voting_center_team_member SET roles=$5 WHERE ${scope} AND subject=$4`,
      [
        ...keys,
        member.id,
        [
          ...member.roles,
          ...(member.provenSignerKeyHashes.length ? ['signer'] : []),
        ],
      ],
    );
  for (const { txId, reason } of reconciled.discarded) {
    const original = drafts.find(
      (d) => d.snapshot.state === 'signing' && d.snapshot.signingTxId === txId,
    );
    const draft = reconciled.team.drafts[original.action];
    await manager.query(
      `UPDATE voting_center_team_signing SET state='discarded' WHERE ${scope} AND tx_id=$4 AND state='collecting'`,
      [...keys, txId],
    );
    await manager.query(
      `UPDATE voting_center_team_draft SET snapshot=$5 WHERE ${scope} AND action=$4`,
      [...keys, original.action, draft],
    );
    await manager.query(
      `INSERT INTO voting_center_team_draft_event(network,role,credential,action,revision,subject,kind,recorded_at) VALUES($1,$2,$3,$4,$5,$6,$7,clock_timestamp())`,
      [...keys, original.action, draft.revision, 'chain', reason],
    );
  }
  await manager.query(
    `UPDATE voting_center_team SET hot_credential=$4, read_only_since=CASE WHEN $5::text IS NULL THEN NULL WHEN read_only_reason IS DISTINCT FROM $5 THEN clock_timestamp() ELSE read_only_since END, read_only_reason=$5 WHERE ${scope}`,
    [
      ...keys,
      chain.hotCredential,
      chain.status.state === 'read-only' ? chain.status.reason : null,
    ],
  );
  return reconciled;
}
