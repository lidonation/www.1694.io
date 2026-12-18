import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ActionSurveysService } from '../action-surveys/action-surveys.service';
import {
  GatewayActions,
  actionRef,
  actionStatus,
} from '../governance/gateway-actions';
import type {
  BallotChoice,
  BallotEntry,
  BallotIdentity,
  RationaleChecklist,
} from './ballot.contract';

const columns = `action, choice, rationale, rationale_draft AS "rationaleDraft",
  rationale_checklist AS "rationaleChecklist",
  include_survey AS "includeSurvey",
  in_ballot AS "inBallot", removed_reason AS "removedReason"`;

type RemovedReason = NonNullable<BallotEntry['removedReason']>;

/**
 * A DRep entry has a rationale when it has a published anchor, draft text, or a
 * constitution checklist included in the rationale with at least one answer marked.
 * An absent anchor is stored as JSON null, not SQL NULL.
 */
const hasRationale = (
  row: string,
) => `(jsonb_typeof(EXCLUDED.rationale) = 'object'
  OR ${row}.rationale_draft IS NOT NULL
  OR (${row}.rationale_checklist @> '{"include":true,"version":1}' AND EXISTS (
    SELECT 1 FROM jsonb_each(${row}.rationale_checklist->'answers') AS answer(id, item)
    WHERE item->>'mark' IN ('yes', 'no', 'unsure')
      AND split_part(id, '.', 1) IN ('common', ${row}.rationale_checklist->>'actionType')
      AND id = ANY($8::text[])
  )))`;

// Keep in sync with the questions rendered by constitutionChecklist.v1.ts.
const checklistV1 = [
  'common.anchor',
  'common.document',
  'common.tenets',
  'treasury-withdrawal.purpose',
  'treasury-withdrawal.prior-funds',
  'treasury-withdrawal.net-change',
  'treasury-withdrawal.audit-allocation',
  'treasury-withdrawal.administrators',
  'treasury-withdrawal.accounts',
  'treasury-withdrawal.ada',
  'parameter-change.named',
  'parameter-change.bounds',
  'parameter-change.review',
  'parameter-change.immutable',
  'hard-fork.sequence',
  'hard-fork.stake',
  'hard-fork.parameters',
  'hard-fork.cost-model',
  'hard-fork.review',
  'committee-update.ratified',
  'committee-update.terms',
  'committee-update.election',
  'new-constitution.script',
  'new-constitution.guardrails',
  'no-confidence.effect',
];

@Injectable()
export class BallotService {
  constructor(
    private readonly db: DataSource,
    private readonly surveys: ActionSurveysService,
    private readonly gateway: GatewayActions,
  ) {}

  private async live() {
    const [epoch, actions] = await Promise.all([
      this.surveys.currentEpoch(),
      this.gateway.openActions(),
    ]);
    return {
      epoch,
      open: new Map(
        actions
          .filter(
            (a) =>
              a.expiration !== null &&
              a.expiration >= epoch &&
              a.enacted_epoch === null &&
              a.ratified_epoch === null &&
              a.dropped_epoch === null &&
              a.expired_epoch === null,
          )
          .map((a) => [actionRef(a), a.expiration]),
      ),
    };
  }

  /** Enacted and dropped actions are named; any other way of leaving voting is "closed". */
  private async reasons(refs: string[], epoch: number) {
    const known = await this.gateway.byIds(refs);
    return refs.map((ref): RemovedReason => {
      const action = known.get(ref);
      const status = action ? actionStatus(action, epoch) : null;
      return status === 'enacted' || status === 'dropped' ? status : 'closed';
    });
  }

  async read({ role, credential }: BallotIdentity) {
    const { epoch, open } = await this.live();
    const entries: BallotEntry[] = await this.db.query(
      `SELECT ${columns} FROM voting_center_ballot WHERE role=$1 AND credential=$2 ORDER BY action`,
      [role, credential],
    );
    const removed = entries
      .filter((entry) => entry.inBallot && !open.has(entry.action))
      .map(({ action }) => action);
    const reasons = new Map<string, RemovedReason>();
    if (removed.length) {
      const named = await this.reasons(removed, epoch);
      removed.forEach((action, i) => reasons.set(action, named[i]));
      await this.db.query(
        `UPDATE voting_center_ballot AS b SET in_ballot=false, removed_reason=r.reason, updated_at=now()
         FROM unnest($3::text[], $4::text[]) AS r(action, reason)
         WHERE b.role=$1 AND b.credential=$2 AND b.action=r.action AND b.in_ballot`,
        [role, credential, removed, named],
      );
    }
    return {
      entries: entries
        .map((entry) => {
          const reason = reasons.get(entry.action);
          return reason
            ? { ...entry, inBallot: false, removedReason: reason }
            : entry;
        })
        .sort(
          (a, b) =>
            (open.get(a.action) ?? Infinity) -
              (open.get(b.action) ?? Infinity) ||
            a.action.localeCompare(b.action),
        ),
    };
  }

  async save(
    { role, credential }: BallotIdentity,
    action: string,
    value: BallotChoice,
  ) {
    const parameters = [
      role,
      credential,
      action,
      value.choice,
      JSON.stringify(value.rationale),
      value.includeSurvey,
      value.inBallot,
    ];
    if ((await this.live()).open.has(action)) {
      // A DRep vote enters the ballot only with a rationale; one already there keeps its place.
      await this.db.query(
        `INSERT INTO voting_center_ballot (role, credential, action, choice, rationale, include_survey, in_ballot)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,
           $7 AND ($1 <> 'drep' OR jsonb_typeof($5::jsonb) = 'object'))
         ON CONFLICT (role, credential, action) DO UPDATE SET
           choice=EXCLUDED.choice, rationale=EXCLUDED.rationale,
           include_survey=EXCLUDED.include_survey,
           in_ballot=$7 AND ($1 <> 'drep' OR voting_center_ballot.in_ballot
             OR ${hasRationale('voting_center_ballot')}),
           removed_reason=NULL, updated_at=now()`,
        [...parameters, checklistV1],
      );
      return;
    }
    // A closed action only updates a row the voter already has, so writes cannot add rows for arbitrary action IDs.
    const changed: unknown[] = value.inBallot
      ? []
      : await this.db.query(
          `WITH changed AS (
             UPDATE voting_center_ballot SET choice=$4, rationale=$5::jsonb, include_survey=$6,
               in_ballot=$7, removed_reason=NULL, updated_at=now()
             WHERE role=$1 AND credential=$2 AND action=$3 RETURNING action)
           SELECT action FROM changed`,
          parameters,
        );
    if (!changed.length)
      throw new NotFoundException('Action is not open for voting');
  }

  /**
   * Stores the draft text, and the checklist when one is given, on a row the
   * voter already has. A published anchor describes the old text, so it is
   * dropped when the text changes.
   */
  async saveRationaleDraft(
    { role, credential }: BallotIdentity,
    action: string,
    text: string,
    checklist?: RationaleChecklist | null,
  ) {
    const changed: unknown[] = await this.db.query(
      `WITH changed AS (
         UPDATE voting_center_ballot SET rationale_draft=$4,
           rationale=CASE WHEN rationale_draft IS NOT DISTINCT FROM $4 THEN rationale END,
           rationale_checklist=CASE WHEN $5 THEN $6::jsonb ELSE rationale_checklist END,
           updated_at=now()
         WHERE role=$1 AND credential=$2 AND action=$3 RETURNING action)
       SELECT action FROM changed`,
      [
        role,
        credential,
        action,
        text.trim() ? text : null,
        checklist !== undefined,
        checklist ? JSON.stringify(checklist) : null,
      ],
    );
    if (!changed.length)
      throw new NotFoundException('Choose a vote before writing a rationale');
  }

  async attachRationale(
    { role, credential }: BallotIdentity,
    action: string,
    expectedDraft: string,
    rationale: NonNullable<BallotChoice['rationale']>,
  ) {
    if (!(await this.live()).open.has(action))
      throw new NotFoundException('Action is not open for voting');
    const changed: unknown[] = await this.db.query(
      `WITH changed AS (
         UPDATE voting_center_ballot SET rationale=$5::jsonb, updated_at=now()
         WHERE role=$1 AND credential=$2 AND action=$3 AND in_ballot AND rationale_draft=$4
         RETURNING action)
       SELECT action FROM changed`,
      [role, credential, action, expectedDraft, JSON.stringify(rationale)],
    );
    if (!changed.length)
      throw new ConflictException('Ballot or rationale draft changed');
  }

  async removeMatching(
    { role, credential }: BallotIdentity,
    action: string,
    value: BallotChoice,
    deleted = false,
  ) {
    await this.db.query(
      `UPDATE voting_center_ballot SET in_ballot=false, removed_reason=$8, updated_at=now()
       WHERE role=$1 AND credential=$2 AND action=$3 AND choice=$4
         AND rationale IS NOT DISTINCT FROM $5::jsonb AND include_survey=$6 AND in_ballot=$7`,
      [
        role,
        credential,
        action,
        value.choice,
        JSON.stringify(value.rationale),
        value.includeSurvey,
        value.inBallot,
        deleted ? 'draft_deleted' : null,
      ],
    );
  }
}
