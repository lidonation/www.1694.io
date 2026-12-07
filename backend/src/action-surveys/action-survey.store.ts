import type { EntityManager } from 'typeorm';
import type { Pin } from './action-surveys.contract';
import { choose, mapChoices, type Candidate } from './selection';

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
  published: boolean;
}

export async function activeActions(
  db: EntityManager,
  epoch: number,
  ref?: string,
): Promise<Action[]> {
  const [hash, index] = ref?.split('#') ?? [];
  return db.query(
    `
    SELECT p.id, p.tx_hash || '#' || p.cert_index AS ref, p.expiration_epoch AS expiry,
      p.created_at + interval '6 hours' > clock_timestamp() AS grace_open,
      COALESCE(m.anchor_check = 'match' AND jsonb_typeof(m.json_metadata->'body') = 'object'
        AND (m.json_metadata->'body' ? 'cip179') AND (l.proposal_id IS NULL OR EXISTS (
        SELECT 1 FROM cip179_surveys ls JOIN cip179_questions lq
          ON (ls.tx_hash, ls.survey_index) = (lq.survey_tx_hash, lq.survey_index)
        WHERE (ls.tx_hash, ls.survey_index) = (l.survey_tx_hash, l.survey_index)
          AND l.valid AND ls.content_anchor_url IS NOT NULL AND ls.content_check IS NULL
          AND lq.type_tag = 1 AND lq.option_count = 3 AND lq.options IS NULL)), false) AS anchor_pending,
      CASE WHEN l.valid THEN l.survey_tx_hash END AS linked_hash,
      CASE WHEN l.valid THEN l.survey_index END AS linked_index,
      pin.survey_tx_hash AS pinned_hash, pin.survey_index AS pinned_index,
      own.tx_hash AS platform_hash, own.survey_index AS platform_index,
      EXISTS (SELECT 1 FROM voting_center_survey_definition d
        JOIN cip179_payloads cp ON cp.tx_hash = d.tx_hash AND cp.label = 17
        WHERE d.proposal_id = p.id) AS published
    FROM proposals p
    LEFT JOIN proposal_metadata m ON m.proposal_id = p.id
    LEFT JOIN cip179_action_links l ON l.proposal_id = p.id
    LEFT JOIN voting_center_survey_pin pin ON pin.proposal_id = p.id
    LEFT JOIN LATERAL (
      SELECT d.tx_hash, d.survey_index FROM voting_center_survey_definition d
      JOIN cip179_surveys s ON (s.tx_hash, s.survey_index) = (d.tx_hash, d.survey_index)
      WHERE d.proposal_id = p.id AND s.valid AND s.cancelled_tx_hash IS NULL
        AND s.end_epoch = p.expiration_epoch
      ORDER BY s.slot, d.tx_hash LIMIT 1
    ) own ON true
    WHERE p.expiration_epoch >= $1 AND p.enacted_epoch IS NULL AND p.dropped_epoch IS NULL
      AND p.expired_epoch IS NULL AND p.ratified_epoch IS NULL
      AND ($2::text IS NULL OR (p.tx_hash = $2 AND p.cert_index = $3))
    ORDER BY p.created_at, p.tx_hash, p.cert_index`,
    [epoch, hash ?? null, index ?? null],
  );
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
  return actions.map((a) =>
    choose(
      matching(lookup, a.linked_hash, a.linked_index, a.expiry),
      matching(lookup, a.pinned_hash, a.pinned_index, a.expiry),
      a.platform_hash === null
        ? null
        : {
            txHash: a.platform_hash,
            index: a.platform_index,
            roles: [0, 3],
            ...mapChoices(0, ['Yes', 'No', 'Abstain']),
          },
    ),
  );
}

export async function savePin(
  db: EntityManager,
  action: Action,
  pin: Pin,
  reviewer: string,
) {
  const rows: { proposal_id: string }[] = await db.query(
    `INSERT INTO voting_center_survey_pin (proposal_id, survey_tx_hash, survey_index, pinned_by)
    SELECT id, $2, $3, $4 FROM proposals WHERE id = $1 AND created_at + interval '6 hours' > clock_timestamp() ON CONFLICT (proposal_id) DO UPDATE SET survey_tx_hash = EXCLUDED.survey_tx_hash,
    survey_index = EXCLUDED.survey_index, pinned_by = EXCLUDED.pinned_by, pinned_at = clock_timestamp() RETURNING proposal_id`,
    [action.id, pin.survey.txHash, pin.survey.index, reviewer],
  );
  return rows.length === 1;
}
