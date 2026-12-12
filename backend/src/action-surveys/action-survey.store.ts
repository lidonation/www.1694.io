import type { EntityManager } from 'typeorm';
import {
  actionRef,
  mapBounded,
  type ActionAnchor,
  type GatewayAction,
  type GatewayActions,
} from '../governance/gateway-actions';
import {
  STAKE_POOL,
  COMMITTEE_MEMBER,
  DREP,
  STAKEHOLDER,
  type Pin,
} from './action-surveys.contract';
import { choose, chooseRole, mapChoices, type Candidate } from './selection';

export interface Action {
  id: string;
  ref: string;
  expiry: number;
  grace_open: boolean;
  anchor_pending: boolean;
  linked_hash: string | null;
  linked_index: number | null;
  pinned_hash: string | null;
  pinned_index: number | null;
  platform_hash: string | null;
  platform_index: number | null;
  platform_roles: number[] | null;
  extension_hash: string | null;
  extension_index: number | null;
  extension_roles: number[] | null;
  extension_published: boolean;
  published: boolean;
}

/** A pin or a CIP-179 link may still change the survey this long after submission. */
const GRACE_MS = 6 * 60 * 60_000;

const graceOpen = (action: GatewayAction, now = Date.now()) =>
  action.submitted_at !== null &&
  new Date(action.submitted_at).getTime() + GRACE_MS > now;

/** Open for voting at `epoch`: not yet expired, ratified, enacted or dropped. */
export const isOpen = (action: GatewayAction, epoch: number) =>
  action.expiration !== null &&
  action.expiration >= epoch &&
  action.ratified_epoch === null &&
  action.enacted_epoch === null &&
  action.dropped_epoch === null &&
  action.expired_epoch === null;

const submittedTime = (action: GatewayAction) =>
  action.submitted_at === null
    ? Infinity
    : new Date(action.submitted_at).getTime();

/** A verified anchor whose body declares a CIP-179 survey link. */
function declaresSurvey({ state, document }: ActionAnchor) {
  if (state !== 'match' || !document || typeof document !== 'object')
    return false;
  const body = (document as Record<string, unknown>).body;
  return (
    !!body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    'cip179' in body
  );
}

/**
 * Actions open for voting at `epoch`, from the gateway, oldest submission first.
 * `strictAnchors` makes an anchor the gateway cannot read fail the call instead
 * of counting as "declares no survey", for callers that act irreversibly on it.
 */
export async function activeActions(
  db: EntityManager,
  gateway: GatewayActions,
  epoch: number,
  ref?: string,
  {
    strictAnchors = false,
    listedActions,
  }: { strictAnchors?: boolean; listedActions?: readonly GatewayAction[] } = {},
): Promise<Action[]> {
  const listed =
    listedActions ??
    (ref
      ? [(await gateway.findWithPoint(ref))?.action ?? null]
      : await gateway.openActions());
  const open = listed
    .filter((a): a is GatewayAction => a !== null && isOpen(a, epoch))
    .sort(
      (a, b) =>
        submittedTime(a) - submittedTime(b) ||
        a.tx_hash.localeCompare(b.tx_hash) ||
        a.cert_index - b.cert_index,
    );
  if (!open.length) return [];
  const declared = await mapBounded(open, async (a) =>
    declaresSurvey(
      await (strictAnchors ? gateway.anchorOrThrow(a) : gateway.anchor(a)),
    ),
  );
  const rows: Omit<Action, 'ref' | 'expiry' | 'grace_open'>[] = await db.query(
    `
    SELECT a.id,
      a.declared AND (l.proposal_id IS NULL OR EXISTS (
        SELECT 1 FROM cip179_surveys ls JOIN cip179_questions lq
          ON (ls.tx_hash, ls.survey_index) = (lq.survey_tx_hash, lq.survey_index)
        WHERE (ls.tx_hash, ls.survey_index) = (l.survey_tx_hash, l.survey_index)
          AND l.valid AND ls.content_anchor_url IS NOT NULL AND ls.content_check IS NULL
          AND lq.type_tag = 1 AND lq.option_count = 3 AND lq.options IS NULL)) AS anchor_pending,
      CASE WHEN l.valid THEN l.survey_tx_hash END AS linked_hash,
      CASE WHEN l.valid THEN l.survey_index END AS linked_index,
      pin.survey_tx_hash AS pinned_hash, pin.survey_index AS pinned_index,
      own.tx_hash AS platform_hash, own.survey_index AS platform_index,
      own.eligible_roles AS platform_roles,
      extra.tx_hash AS extension_hash, extra.survey_index AS extension_index,
      extra.eligible_roles AS extension_roles,
      EXISTS (SELECT 1 FROM voting_center_survey_definition d
        JOIN cip179_payloads cp ON cp.tx_hash = d.tx_hash AND cp.label = 17
        WHERE d.proposal_id = a.id AND d.role_extension) AS extension_published,
      EXISTS (SELECT 1 FROM voting_center_survey_definition d
        JOIN cip179_payloads cp ON cp.tx_hash = d.tx_hash AND cp.label = 17
        WHERE d.proposal_id = a.id AND NOT d.role_extension) AS published
    FROM unnest($1::text[], $2::integer[], $3::boolean[]) WITH ORDINALITY a(id, expiry, declared, position)
    LEFT JOIN cip179_action_links l ON l.proposal_id = a.id
    LEFT JOIN voting_center_survey_pin pin ON pin.proposal_id = a.id
    LEFT JOIN LATERAL (
      SELECT d.tx_hash, d.survey_index, s.eligible_roles FROM voting_center_survey_definition d
      JOIN cip179_surveys s ON (s.tx_hash, s.survey_index) = (d.tx_hash, d.survey_index)
      WHERE d.proposal_id = a.id AND NOT d.role_extension AND s.valid AND s.cancelled_tx_hash IS NULL
        AND s.end_epoch = a.expiry
      ORDER BY s.slot, d.tx_hash LIMIT 1
    ) own ON true
    LEFT JOIN LATERAL (
      SELECT d.tx_hash, d.survey_index, s.eligible_roles FROM voting_center_survey_definition d
      JOIN cip179_surveys s ON (s.tx_hash, s.survey_index) = (d.tx_hash, d.survey_index)
      WHERE d.proposal_id = a.id AND d.role_extension AND s.valid AND s.cancelled_tx_hash IS NULL
        AND s.end_epoch = a.expiry
      ORDER BY s.slot, d.tx_hash LIMIT 1
    ) extra ON true
    ORDER BY a.position`,
    [open.map((a) => a.id), open.map((a) => a.expiration), declared],
  );
  const now = Date.now();
  return rows.map((row, i) => ({
    ...row,
    ref: actionRef(open[i]),
    expiry: open[i].expiration,
    grace_open: graceOpen(open[i], now),
  }));
}

interface QuestionRow {
  tx_hash: string;
  survey_index: number;
  end_epoch: number;
  eligible_roles: number[];
  question_index: number;
  options: string[] | null;
  external_labels: unknown;
}

type Ref = { txHash: string | null; index: number | null };
const key = (txHash: string, index: number) => `${txHash}#${index}`;
export async function candidates(db: EntityManager, refs: Ref[]) {
  const unique = [
    ...new Set(
      refs.flatMap(({ txHash, index }) =>
        txHash === null || index === null ? [] : [key(txHash, index)],
      ),
    ),
  ];
  const lookup = new Map<string, Candidate & { endEpoch: number }>();
  const ambiguous = new Set<string>();
  if (!unique.length) return lookup;
  const rows: QuestionRow[] = await db.query(
    `
    SELECT s.tx_hash, s.survey_index, s.eligible_roles, s.end_epoch, q.question_index, q.options,
      CASE WHEN s.content_check = 'match' THEN s.content_json->'questions'->q.question_index->'options' END AS external_labels
    FROM unnest($1::text[], $2::integer[]) r(tx_hash, survey_index)
    JOIN cip179_surveys s USING (tx_hash, survey_index)
    JOIN cip179_questions q ON (q.survey_tx_hash, q.survey_index) = (s.tx_hash, s.survey_index)
    WHERE s.valid AND s.cancelled_tx_hash IS NULL AND s.spec_version = 5 AND s.submission_mode = 0 AND q.type_tag = 1
      AND q.option_count = 3 AND NOT EXISTS (SELECT 1 FROM cip179_questions other
        WHERE (other.survey_tx_hash, other.survey_index) = (s.tx_hash, s.survey_index)
          AND other.required AND other.question_index <> q.question_index)`,
    [
      unique.map((ref) => ref.split('#')[0]),
      unique.map((ref) => Number(ref.split('#')[1])),
    ],
  );
  for (const row of rows) {
    const mapping = mapChoices(
      row.question_index,
      row.options ?? row.external_labels,
    );
    if (!mapping) continue;
    const ref = key(row.tx_hash, row.survey_index);
    if (lookup.has(ref)) ambiguous.add(ref);
    lookup.set(ref, {
      txHash: row.tx_hash,
      index: row.survey_index,
      roles: row.eligible_roles,
      endEpoch: row.end_epoch,
      ...mapping,
    });
  }
  for (const ref of ambiguous) lookup.delete(ref);
  return lookup;
}

export function matching(
  lookup: Awaited<ReturnType<typeof candidates>>,
  txHash: string | null,
  index: number | null,
  expiry: number,
): Candidate | null {
  const row =
    txHash === null || index === null
      ? undefined
      : lookup.get(key(txHash, index));
  return row?.endEpoch === expiry ? row : null;
}

export async function assignments(db: EntityManager, actions: Action[]) {
  const lookup = await candidates(
    db,
    actions.flatMap((a) => [
      { txHash: a.linked_hash, index: a.linked_index },
      { txHash: a.pinned_hash, index: a.pinned_index },
    ]),
  );
  const own = (
    txHash: string | null,
    index: number | null,
    roles: number[],
  ): Candidate | null =>
    typeof txHash !== 'string' || typeof index !== 'number'
      ? null
      : { txHash, index, roles, ...mapChoices(0, ['Yes', 'No', 'Abstain']) };
  return actions.map((a) => {
    const linked = matching(lookup, a.linked_hash, a.linked_index, a.expiry);
    const pinned = matching(lookup, a.pinned_hash, a.pinned_index, a.expiry);
    const platform = own(
      a.platform_hash,
      a.platform_index,
      a.platform_roles ?? [DREP, STAKEHOLDER],
    );
    const extension = own(
      a.extension_hash,
      a.extension_index,
      a.extension_roles ?? [],
    );
    return {
      ...choose(linked, pinned, platform),
      spo: chooseRole(
        STAKE_POOL,
        linked,
        pinned,
        extension?.roles.includes(STAKE_POOL) ? extension : platform,
      ),
      committee: chooseRole(
        COMMITTEE_MEMBER,
        linked,
        pinned,
        extension?.roles.includes(COMMITTEE_MEMBER) ? extension : platform,
      ),
    };
  });
}

/** Pins while the gateway still has the action inside its six-hour window. */
export async function savePin(
  db: EntityManager,
  gateway: GatewayActions,
  action: Action,
  pin: Pin,
  reviewer: string,
) {
  const current = (await gateway.findWithPoint(action.ref))?.action;
  if (!current || current.id !== action.id || !graceOpen(current)) return false;
  await db.query(
    `INSERT INTO voting_center_survey_pin (proposal_id, survey_tx_hash, survey_index, pinned_by)
    VALUES ($1, $2, $3, $4) ON CONFLICT (proposal_id) DO UPDATE SET survey_tx_hash = EXCLUDED.survey_tx_hash,
    survey_index = EXCLUDED.survey_index, pinned_by = EXCLUDED.pinned_by, pinned_at = clock_timestamp()`,
    [action.id, pin.survey.txHash, pin.survey.index, reviewer],
  );
  return true;
}
