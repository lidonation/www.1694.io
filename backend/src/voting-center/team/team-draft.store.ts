import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { TeamIdentity } from './team-storage.contract';
import {
  updateTeamDraft,
  type DraftCommand,
  type DraftUpdate,
  type TeamDraft,
  type TeamRole,
} from './team-draft';

const scope = 'network = $1 AND role = $2 AND credential = $3';
const actionScope = `${scope} AND action = $4`;
const key = (team: TeamIdentity) => [team.network, team.role, team.credential];

/** Internal store. Callers must authenticate the subject and resolve the team
 * and its current signer eligibility before invoking it. Team writers take
 * the team row lock before touching membership, drafts or signing rows. */
@Injectable()
export class TeamDraftStore {
  constructor(private readonly db: DataSource) {}

  async read(team: TeamIdentity, action: string, subject: string) {
    const [row] = await this.db.query<{ snapshot: TeamDraft }[]>(
      `SELECT snapshot FROM voting_center_team_draft
       WHERE ${actionScope} AND EXISTS (
         SELECT 1 FROM voting_center_team_member WHERE ${scope} AND subject = $5
       )`,
      [...key(team), action, subject],
    );
    return row?.snapshot ?? null;
  }

  change(
    team: TeamIdentity,
    action: string,
    subject: string,
    command: DraftCommand,
    refresh?: (manager: EntityManager) => Promise<{ retired: boolean }>,
  ): Promise<DraftUpdate> {
    const teamKey = key(team);
    const draftKey = [...teamKey, action];
    return this.db.transaction(async (manager): Promise<DraftUpdate> => {
      const [settings] = await manager.query<{ approvals_required: number }[]>(
        `SELECT approvals_required FROM voting_center_team WHERE ${scope} FOR UPDATE`,
        teamKey,
      );
      if (!settings) return { ok: false, reason: 'forbidden' };
      if (refresh && (await refresh(manager)).retired)
        return { ok: false, reason: 'forbidden' };
      const members = await manager.query<
        { subject: string; roles: TeamRole[] }[]
      >(
        `SELECT subject, roles FROM voting_center_team_member WHERE ${scope}`,
        teamKey,
      );
      const roles = new Map(
        members.map((member) => [member.subject, member.roles]),
      );
      if (!roles.has(subject)) return { ok: false, reason: 'forbidden' };
      const [row] = await manager.query<{ snapshot: TeamDraft }[]>(
        `SELECT snapshot FROM voting_center_team_draft WHERE ${actionScope}`,
        draftKey,
      );
      const now = new Date().toISOString();
      if (!row && command.type !== 'save')
        return { ok: false, reason: 'invalid-state' };
      const draft: TeamDraft = row?.snapshot ?? {
        state: 'drafting',
        revision: 0,
        version: 0,
        author: subject,
        choice: 'abstain',
        rationale: '',
        savedAt: now,
        approvals: [],
      };
      const update = updateTeamDraft(
        draft,
        command,
        subject,
        {
          roles,
          approvalsRequired: settings.approvals_required,
        },
        now,
      );
      if (!update.ok || update.draft === draft) return update;
      if (update.discardedTxId) {
        const discarded = await manager.query<{ tx_id: string }[]>(
          `WITH changed AS (
             UPDATE voting_center_team_signing SET state = 'discarded'
             WHERE ${actionScope} AND tx_id = $5 AND state = 'collecting'
             RETURNING tx_id
           ) SELECT tx_id FROM changed`,
          [...draftKey, update.discardedTxId],
        );
        if (discarded.length !== 1)
          return { ok: false, reason: 'invalid-state' };
      }
      await manager.query(
        `INSERT INTO voting_center_team_draft (network, role, credential, action, snapshot)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (network, role, credential, action)
         DO UPDATE SET snapshot = EXCLUDED.snapshot`,
        [...draftKey, update.draft],
      );
      if (update.draft.version !== draft.version) {
        await manager.query(
          `INSERT INTO voting_center_team_draft_version (network, role, credential, action, version, snapshot)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [...draftKey, update.draft.version, update.draft],
        );
      }
      await manager.query(
        `INSERT INTO voting_center_team_draft_event (network, role, credential, action, revision, subject, kind, recorded_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [...draftKey, update.draft.revision, subject, command.type, now],
      );
      return update;
    });
  }
}
