import { Cbor, CborError, decodeCbor } from './cbor';
import { Cip179Chain, MetadataRow, NOTE_KEY_LABEL } from './chain-source';
import { satisfies } from './native-script';
import {
  CIP179_LABEL,
  CIP179_VERSION,
  Credential,
  Decoded,
  Definition,
  PayloadError,
  Response,
  ROLE,
  decodeNoteKey,
  decodePayload,
  pgText,
  storable,
} from './payload';
import {
  Decision,
  SurveyState,
  SurveyInvalidReason,
  ChainPosition,
  decide,
  definitionProblem,
  newestCounted,
} from './validate';

type Query = <T = unknown>(sql: string, params?: unknown[]) => Promise<T[]>;

export interface Cip179IndexOptions {
  /** db-sync transaction ids read per query. */
  windowTxIds: bigint;
  /** Windows per run, so a backfill spreads over runs. */
  maxWindows: number;
  /** How far back a rollback is searched and rescanned (mainnet 3k/f). */
  rollbackSlots: bigint;
  /** Where a fresh index starts. */
  startSlot: bigint;
  /** External survey documents fetched per run (implementation guide step 13). */
  contentFetchLimit: number;
}
export const DEFAULT_OPTIONS: Cip179IndexOptions = {
  windowTxIds: 200_000n,
  maxWindows: 25,
  rollbackSlots: 129_600n,
  startSlot: 0n,
  contentFetchLimit: 5,
};

export type ContentFetch = (
  url: string,
  hash: string,
) => Promise<{ check: 'match' | 'mismatch' | 'unreachable'; json: unknown }>;

export interface Cip179RunResult {
  status: 'indexed' | 'source_not_ready';
  rows: number;
  rolledBackBlocks: number;
  recomputed: number;
  finalized: number;
  caughtUp: boolean;
}

const surveyKey = (txHash: string, index: number) => `${txHash}#${index}`;
const splitKey = (key: string): [string, number] => {
  const [tx, index] = key.split('#');
  return [tx, Number(index)];
};
interface LinkRow {
  proposal_id: string;
  survey_tx_hash: string | null;
  survey_index: number | null;
  spec_version: number | null;
  expiration_epoch: number | null;
  invalid_reason: string | null;
}
const sameLink = (a: LinkRow, b: LinkRow) =>
  a.survey_tx_hash === b.survey_tx_hash &&
  a.survey_index === b.survey_index &&
  a.spec_version === b.spec_version &&
  a.expiration_epoch === b.expiration_epoch &&
  a.invalid_reason === b.invalid_reason;

const TABLES = [
  'cip179_responses',
  'cip179_cancellations',
  'cip179_surveys',
  'note_key_announcements',
  'cip179_payloads',
] as const;

/** Why a cancellation does not count, in the order they are checked. */
function cancellationProblem(
  c: { owner_proven: boolean; epoch: number },
  survey: { owner_hash: string | null; end_epoch: number } | undefined,
): 'survey_not_found' | 'owner_not_proven' | 'after_end_epoch' | null {
  if (!survey?.owner_hash) return 'survey_not_found';
  if (!c.owner_proven) return 'owner_not_proven';
  if (c.epoch > survey.end_epoch) return 'after_end_epoch';
  return null;
}

/**
 * Indexes every CIP-179 survey, response and cancellation from db-sync and
 * decides each response (implementation guide steps 1 to 13). Rows are
 * written in chain order; decisions are recomputed from stored facts for the
 * surveys a run touched.
 */
export class Cip179Indexer {
  private readonly touched = new Set<string>();
  private readonly touchedKeys = new Set<string>();

  constructor(
    private readonly db: Query,
    private readonly chain: Cip179Chain,
    private readonly options: Cip179IndexOptions = DEFAULT_OPTIONS,
    private readonly fetchContent: ContentFetch | null = null,
  ) {}

  async run(): Promise<Cip179RunResult> {
    const tip = await this.chain.tip();
    if (!tip)
      return {
        status: 'source_not_ready',
        rows: 0,
        rolledBackBlocks: 0,
        recomputed: 0,
        finalized: 0,
        caughtUp: false,
      };
    let rolledBackBlocks = 0;
    let after = await this.cursor();
    if (after === null) after = await this.start();
    else if (!(await this.chain.blockExists(after.blockHash))) {
      rolledBackBlocks = await this.rollback(after.slot, tip.epoch);
      const point = await this.chain.pointAtSlot(
        after.slot - this.options.rollbackSlots,
      );
      after = { txId: point?.txId ?? 0n, blockHash: '', slot: 0n };
    }

    let rows = 0;
    let from = after.txId;
    const read = new Set<string>();
    for (let w = 0; w < this.options.maxWindows && from < tip.maxTxId; w++) {
      const upTo =
        from + this.options.windowTxIds < tip.maxTxId
          ? from + this.options.windowTxIds
          : tip.maxTxId;
      for (const row of await this.chain.metadata(from, upTo)) {
        await this.ingest(row);
        read.add(row.blockHash);
        rows++;
      }
      from = upTo;
    }

    // The cursor point is taken before the blocks just read are checked, so a
    // rollback after the check also removes the cursor's block and the next
    // run finds it.
    const point = await this.chain.pointAtOrBefore(from);
    const existing = await this.chain.existingBlocks([...read]);
    const vanished = [...read].filter((h) => !existing.has(h));
    await this.removeBlocks(vanished);
    rolledBackBlocks += vanished.length;

    await this.refreshLinks();
    // Only surveys whose end epoch the index has read past are re-checked, so
    // a backfill never finalizes a survey before its responses are stored.
    const finalized = point ? await this.snapshot(point.epoch) : 0;
    const recomputed = this.touched.size;
    for (const key of this.touched) await this.recompute(key);
    for (const credential of this.touchedKeys)
      await this.recomputeNoteKeys(credential);
    this.touched.clear();
    this.touchedKeys.clear();

    if (point)
      await this.db(
        `INSERT INTO cip179_index_state (id, slot, block_hash, tx_id) VALUES (1, $1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET slot = EXCLUDED.slot, block_hash = EXCLUDED.block_hash,
           tx_id = EXCLUDED.tx_id, updated_at = now()`,
        [point.slot.toString(), point.blockHash, point.txId.toString()],
      );
    return {
      status: 'indexed',
      rows,
      rolledBackBlocks,
      recomputed,
      finalized,
      caughtUp: from >= tip.maxTxId,
    };
  }

  private async cursor() {
    const [row] = await this.db<{
      tx_id: string;
      block_hash: string;
      slot: string;
    }>(
      'SELECT tx_id::text, block_hash, slot::text FROM cip179_index_state WHERE id = 1',
    );
    return row
      ? {
          txId: BigInt(row.tx_id),
          blockHash: row.block_hash,
          slot: BigInt(row.slot),
        }
      : null;
  }

  private async start() {
    if (this.options.startSlot <= 0n)
      return { txId: 0n, blockHash: '', slot: 0n };
    const point = await this.chain.pointAtSlot(this.options.startSlot - 1n);
    return { txId: point?.txId ?? 0n, blockHash: '', slot: 0n };
  }

  /** Removes rows from blocks db-sync no longer has, and marks what they touched. */
  private async rollback(
    cursorSlot: bigint,
    tipEpoch: number,
  ): Promise<number> {
    const since = (cursorSlot - this.options.rollbackSlots).toString();
    const stored = await this.db<{ block_hash: string }>(
      'SELECT DISTINCT block_hash FROM cip179_payloads WHERE slot >= $1',
      [since],
    );
    const existing = await this.chain.existingBlocks(
      stored.map((r) => r.block_hash),
    );
    const gone = stored
      .map((r) => r.block_hash)
      .filter((h) => !existing.has(h));
    await this.removeBlocks(gone);
    // A rollback near an epoch boundary can change an end-epoch snapshot.
    // (UPDATE ... RETURNING comes back wrapped by the driver, so select first.)
    const reopened = await this.db<{ key: string }>(
      `SELECT tx_hash || '#' || survey_index AS key FROM cip179_surveys WHERE final AND valid AND end_epoch >= $1`,
      [tipEpoch - 2],
    );
    reopened.forEach((r) => this.touched.add(r.key));
    if (reopened.length) {
      await this.db(
        `UPDATE cip179_responses r SET role_held_end_epoch = NULL FROM cip179_surveys s
         WHERE s.final AND s.valid AND s.end_epoch >= $1 AND r.survey_tx_hash = s.tx_hash AND r.survey_index = s.survey_index`,
        [tipEpoch - 2],
      );
      await this.db(
        'UPDATE cip179_surveys SET final = false, updated_at = now() WHERE final AND valid AND end_epoch >= $1',
        [tipEpoch - 2],
      );
    }
    return gone.length;
  }

  /** Deletes the rows read from blocks db-sync no longer has, and marks what they touched. */
  private async removeBlocks(gone: string[]) {
    if (gone.length) {
      const refs = await this.db<{ key: string }>(
        `SELECT survey_tx_hash || '#' || survey_index AS key FROM cip179_responses
           WHERE block_hash = ANY($1) AND survey_tx_hash IS NOT NULL
         UNION SELECT survey_tx_hash || '#' || survey_index FROM cip179_cancellations
           WHERE block_hash = ANY($1) AND survey_tx_hash IS NOT NULL
         UNION SELECT tx_hash || '#' || survey_index FROM cip179_surveys WHERE block_hash = ANY($1)`,
        [gone],
      );
      refs.forEach((r) => this.touched.add(r.key));
      const keys = await this.db<{ credential_hash: string }>(
        'SELECT DISTINCT credential_hash FROM note_key_announcements WHERE block_hash = ANY($1) AND credential_hash IS NOT NULL',
        [gone],
      );
      keys.forEach((k) => this.touchedKeys.add(k.credential_hash));
      for (const table of TABLES)
        await this.db(`DELETE FROM ${table} WHERE block_hash = ANY($1)`, [
          gone,
        ]);
    }
  }

  /** Mechanism A: the credential is a required signer, or a native script they satisfy. */
  private async signerProof(
    credential: Credential,
    row: MetadataRow,
    signers: Set<string>,
  ): Promise<'required_signers' | 'native_script' | null> {
    if (credential.kind === 0)
      return signers.has(credential.hash) ? 'required_signers' : null;
    const script = await this.chain.script(credential.hash);
    if (script === null || script === 'plutus') return null;
    return satisfies(script, {
      signers,
      invalidBefore: row.invalidBefore,
      invalidHereafter: row.invalidHereafter,
    })
      ? 'native_script'
      : null;
  }

  private async ingest(row: MetadataRow) {
    const position = [
      row.txHash,
      row.slot.toString(),
      row.blockHash,
      row.txIndex,
      row.epoch,
    ];
    let decoded: Cbor | null = null;
    let reason: string | null = null;
    let payload: ReturnType<typeof decodePayload> | null = null;
    try {
      decoded = decodeCbor(row.bytes);
      if (row.label === CIP179_LABEL) payload = decodePayload(decoded);
    } catch (e) {
      if (!(e instanceof CborError || e instanceof PayloadError)) throw e;
      reason = e.message;
    }
    await this.db(
      `INSERT INTO cip179_payloads (tx_hash, label, slot, block_hash, tx_index, epoch, payload_tag, item_count, status, reason, cbor)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (tx_hash, label) DO UPDATE SET slot = EXCLUDED.slot, block_hash = EXCLUDED.block_hash,
         tx_index = EXCLUDED.tx_index, epoch = EXCLUDED.epoch, payload_tag = EXCLUDED.payload_tag,
         item_count = EXCLUDED.item_count, status = EXCLUDED.status, reason = EXCLUDED.reason, cbor = EXCLUDED.cbor`,
      [
        row.txHash,
        row.label,
        row.slot.toString(),
        row.blockHash,
        row.txIndex,
        row.epoch,
        payload?.tag ?? null,
        payload?.items.length ?? (reason ? 0 : 1),
        reason ? 'malformed' : 'decoded',
        reason,
        Buffer.from(row.bytes).toString('hex'),
      ],
    );
    if (reason || decoded === null) return;
    if (row.label === NOTE_KEY_LABEL)
      return this.ingestNoteKey(row, decodeNoteKey(decoded), position);
    const signers = await this.chain.signers(row.txId);
    if (payload.tag === 0)
      for (const [i, item] of payload.items.entries())
        await this.ingestDefinition(row, i, item, signers, position);
    else if (payload.tag === 1) {
      const votes = await this.chain.votes(row.txId);
      for (const [i, item] of payload.items.entries())
        await this.ingestResponse(row, i, item, signers, votes, position);
    } else
      for (const [i, item] of payload.items.entries()) {
        const ref = item.ok ? item.value : null;
        let ownerProven = false;
        if (ref) {
          const [survey] = await this.db<{
            owner_kind: 0 | 1 | null;
            owner_hash: string | null;
          }>(
            'SELECT owner_kind, owner_hash FROM cip179_surveys WHERE tx_hash = $1 AND survey_index = $2',
            [ref.txHash, ref.index],
          );
          if (survey?.owner_hash)
            ownerProven = !!(await this.signerProof(
              { kind: survey.owner_kind, hash: survey.owner_hash },
              row,
              signers,
            ));
          this.touched.add(surveyKey(ref.txHash, ref.index));
        }
        await this.db(
          `INSERT INTO cip179_cancellations (tx_hash, cancel_index, slot, block_hash, tx_index, epoch, spec_version,
             survey_tx_hash, survey_index, owner_proven, valid, invalid_reason)
           VALUES ($1,$6,$2,$3,$4,$5,$7,$8,$9,$10,false,$11)
           ON CONFLICT (tx_hash, cancel_index) DO UPDATE SET slot = EXCLUDED.slot, block_hash = EXCLUDED.block_hash,
             tx_index = EXCLUDED.tx_index, epoch = EXCLUDED.epoch, survey_tx_hash = EXCLUDED.survey_tx_hash,
             survey_index = EXCLUDED.survey_index, owner_proven = EXCLUDED.owner_proven`,
          [
            ...position,
            i,
            CIP179_VERSION,
            ref?.txHash ?? null,
            ref?.index ?? null,
            ownerProven,
            ref ? 'pending' : 'malformed',
          ],
        );
      }
  }

  private async ingestDefinition(
    row: MetadataRow,
    index: number,
    item: Decoded<Definition>,
    signers: Set<string>,
    position: unknown[],
  ) {
    const d = item.ok ? item.value : null;
    let invalid: SurveyInvalidReason | null = item.ok
      ? definitionProblem(item.value, row.epoch)
      : item.reason;
    const ownerProven = d
      ? !!(await this.signerProof(d.owner, row, signers))
      : false;
    if (!invalid && !ownerProven) invalid = 'owner_not_proven';
    const key = surveyKey(row.txHash, index);
    await this.db(
      'DELETE FROM cip179_questions WHERE survey_tx_hash = $1 AND survey_index = $2',
      [row.txHash, index],
    );
    await this.db(
      `INSERT INTO cip179_surveys (tx_hash, slot, block_hash, tx_index, epoch, survey_index, spec_version, owner_kind,
         owner_hash, owner_proven, title, description, eligible_roles, end_epoch, submission_mode, content_anchor_url,
         content_anchor_hash, valid, invalid_reason)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (tx_hash, survey_index) DO UPDATE SET slot = EXCLUDED.slot, block_hash = EXCLUDED.block_hash,
         tx_index = EXCLUDED.tx_index, epoch = EXCLUDED.epoch, owner_proven = EXCLUDED.owner_proven,
         valid = EXCLUDED.valid, invalid_reason = EXCLUDED.invalid_reason, updated_at = now()`,
      [
        ...position,
        index,
        d?.specVersion ?? item.version ?? null,
        d?.owner.kind ?? null,
        d?.owner.hash ?? null,
        ownerProven,
        pgText(d?.title),
        pgText(d?.description),
        d?.eligibleRoles ?? null,
        d?.endEpoch ?? null,
        d?.submission.mode ?? null,
        pgText(d?.contentAnchor?.url),
        d?.contentAnchor?.hash ?? null,
        invalid === null,
        invalid,
      ],
    );
    if (d)
      for (const [i, q] of d.questions.entries())
        await this.db(
          `INSERT INTO cip179_questions (survey_tx_hash, survey_index, question_index, spec_version, type_tag, prompt,
             required, options, option_count, spec)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            row.txHash,
            index,
            i,
            d.specVersion,
            q.tag,
            pgText(q.prompt),
            q.required,
            'options' in q && q.options
              ? q.options.map((o) => pgText(o))
              : null,
            'optionCount' in q ? q.optionCount : null,
            JSON.stringify(storable(q)),
          ],
        );
    this.touched.add(key);
  }

  private async ingestResponse(
    row: MetadataRow,
    index: number,
    item: Decoded<Response>,
    signers: Set<string>,
    votes: Awaited<ReturnType<Cip179Chain['votes']>>,
    position: unknown[],
  ) {
    const r = item.ok ? item.value : null;
    let signerProof: 'required_signers' | 'native_script' | null = null;
    let voteActions: string[] = [];
    let roleHeld: boolean | null = null;
    if (r) {
      signerProof = await this.signerProof(r.credential, row, signers);
      voteActions = votes
        .filter(
          (v) =>
            v.role === r.role &&
            v.credential.kind === r.credential.kind &&
            v.credential.hash === r.credential.hash,
        )
        .map((v) => v.action);
      roleHeld = await this.chain.roleHeld(
        r.role,
        r.credential,
        row.txId + 1n,
        row.epoch,
      );
      this.touched.add(surveyKey(r.surveyRef.txHash, r.surveyRef.index));
    }
    const malformed = item.ok ? null : item.reason;
    await this.db(
      `INSERT INTO cip179_responses (tx_hash, slot, block_hash, tx_index, epoch, response_index, spec_version,
         survey_tx_hash, survey_index, role, credential_kind, credential_hash, answers, sealed_answers, rationale_url,
         rationale_hash, malformed_reason, signer_proof, vote_actions, role_held, role_held_end_epoch, counted,
         exclusion_reason, proof, is_latest, decided_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,NULL,false,$21,NULL,false,now())
       ON CONFLICT (tx_hash, response_index) DO UPDATE SET slot = EXCLUDED.slot, block_hash = EXCLUDED.block_hash,
         tx_index = EXCLUDED.tx_index, epoch = EXCLUDED.epoch, signer_proof = EXCLUDED.signer_proof,
         vote_actions = EXCLUDED.vote_actions, role_held = EXCLUDED.role_held`,
      [
        ...position,
        index,
        r?.specVersion ?? item.version ?? null,
        r?.surveyRef.txHash ?? null,
        r?.surveyRef.index ?? null,
        r && r.role <= ROLE.KEYHOLDER ? r.role : null,
        r?.credential.kind ?? null,
        r?.credential.hash ?? null,
        r?.answers ? JSON.stringify(storable(r.answers)) : null,
        r?.sealed ?? null,
        pgText(r?.rationale?.url),
        r?.rationale?.hash ?? null,
        malformed,
        signerProof,
        voteActions,
        roleHeld,
        malformed ?? 'survey_not_found',
      ],
    );
  }

  private async ingestNoteKey(
    row: MetadataRow,
    item: ReturnType<typeof decodeNoteKey>,
    position: unknown[],
  ) {
    const a = item.ok ? item.value : null;
    let signerProof = false;
    let drep = false;
    let reason: string | null = item.ok ? null : item.reason;
    if (a) {
      const signers = await this.chain.signers(row.txId);
      signerProof = !!(await this.signerProof(a.credential, row, signers));
      drep = await this.chain.roleHeld(
        ROLE.DREP,
        a.credential,
        row.txId + 1n,
        row.epoch,
      );
      if (!signerProof) reason = 'no_proof';
      else if (!drep) reason = 'not_a_drep';
      this.touchedKeys.add(a.credential.hash);
    }
    await this.db(
      `INSERT INTO note_key_announcements (tx_hash, slot, block_hash, tx_index, epoch, announcement_index, format_version,
         credential_kind, credential_hash, public_key, key_version, signer_proof, drep_registered, valid, invalid_reason)
       VALUES ($1,$2,$3,$4,$5,0,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (tx_hash, announcement_index) DO UPDATE SET slot = EXCLUDED.slot, block_hash = EXCLUDED.block_hash,
         tx_index = EXCLUDED.tx_index, epoch = EXCLUDED.epoch, signer_proof = EXCLUDED.signer_proof,
         drep_registered = EXCLUDED.drep_registered, valid = EXCLUDED.valid, invalid_reason = EXCLUDED.invalid_reason,
         is_latest = false`,
      [
        ...position,
        a?.formatVersion ?? item.version ?? null,
        a?.credential.kind ?? null,
        a?.credential.hash ?? null,
        a?.publicKey ?? null,
        a?.keyVersion ?? null,
        signerProof,
        drep,
        reason === null,
        reason,
      ],
    );
  }

  /** Step 3 and 4: actions whose verified CIP-108 anchor carries `body.cip179`. */
  private async refreshLinks() {
    const anchors = await this.db<{
      proposal_id: string;
      tx_hash: string;
      cert_index: number;
      expiration_epoch: number | null;
      link: unknown;
    }>(
      `SELECT p.id AS proposal_id, lower(p.tx_hash) AS tx_hash, p.cert_index, p.expiration_epoch,
         m.json_metadata->'body'->'cip179' AS link
       FROM proposals p JOIN proposal_metadata m ON m.proposal_id = p.id
       WHERE m.anchor_check = 'match' AND p.tx_hash ~* '^[0-9a-f]{64}$' AND p.cert_index >= 0
         AND jsonb_typeof(m.json_metadata->'body') = 'object' AND m.json_metadata->'body' ? 'cip179'`,
    );
    const before = await this.db<LinkRow>(
      `SELECT proposal_id, survey_tx_hash, survey_index, spec_version, expiration_epoch, invalid_reason
       FROM cip179_action_links`,
    );
    const previous = new Map(before.map((b) => [b.proposal_id, b]));
    const seen = new Set<string>();
    for (const a of anchors) {
      seen.add(a.proposal_id);
      const link = (
        a.link && typeof a.link === 'object' ? a.link : {}
      ) as Record<string, unknown>;
      const txId =
        typeof link.surveyTxId === 'string' &&
        /^[0-9a-f]{64}$/i.test(link.surveyTxId)
          ? link.surveyTxId.toLowerCase()
          : null;
      // A missing or malformed index is a broken link, never index 0 (CIP-179).
      const index =
        Number.isSafeInteger(link.surveyIndex) &&
        (link.surveyIndex as number) >= 0 &&
        (link.surveyIndex as number) <= 0xffff
          ? (link.surveyIndex as number)
          : null;
      const version =
        Number.isSafeInteger(link.specVersion) &&
        Math.abs(link.specVersion as number) <= 0x7fffffff
          ? (link.specVersion as number)
          : null;
      let reason: string | null = null;
      if (link.kind !== 'survey-link' || txId === null || index === null)
        reason = 'malformed_link';
      else if (version !== CIP179_VERSION) reason = 'unsupported_version';
      else {
        const [survey] = await this.db<{
          valid: boolean;
          end_epoch: number | null;
        }>(
          'SELECT valid, end_epoch FROM cip179_surveys WHERE tx_hash = $1 AND survey_index = $2',
          [txId, index],
        );
        if (!survey) reason = 'survey_not_found';
        else if (!survey.valid) reason = 'survey_invalid';
        else if (survey.end_epoch !== a.expiration_epoch)
          reason = 'end_epoch_mismatch';
      }
      const next: LinkRow = {
        proposal_id: a.proposal_id,
        survey_tx_hash: txId,
        survey_index: index,
        spec_version: version,
        expiration_epoch: a.expiration_epoch,
        invalid_reason: reason,
      };
      const old = previous.get(a.proposal_id);
      if (old && sameLink(old, next)) continue;
      for (const row of [old, next])
        if (row?.survey_tx_hash && row.survey_index !== null)
          this.touched.add(surveyKey(row.survey_tx_hash, row.survey_index));
      await this.db(
        `INSERT INTO cip179_action_links (proposal_id, action_tx_hash, action_index, expiration_epoch, spec_version,
           survey_tx_hash, survey_index, valid, invalid_reason)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (proposal_id) DO UPDATE SET expiration_epoch = EXCLUDED.expiration_epoch,
           spec_version = EXCLUDED.spec_version, survey_tx_hash = EXCLUDED.survey_tx_hash,
           survey_index = EXCLUDED.survey_index, valid = EXCLUDED.valid, invalid_reason = EXCLUDED.invalid_reason,
           updated_at = now()`,
        [
          a.proposal_id,
          a.tx_hash,
          a.cert_index,
          a.expiration_epoch,
          version,
          txId,
          index,
          reason === null,
          reason,
        ],
      );
    }
    for (const old of before)
      if (!seen.has(old.proposal_id)) {
        if (old.survey_tx_hash && old.survey_index !== null)
          this.touched.add(surveyKey(old.survey_tx_hash, old.survey_index));
        await this.db(
          'DELETE FROM cip179_action_links WHERE proposal_id = $1',
          [old.proposal_id],
        );
      }
  }

  /** Step 10: once the index has read past a survey's end epoch, roles are checked again as of its last block. */
  private async snapshot(indexedEpoch: number): Promise<number> {
    const due = await this.db<{
      tx_hash: string;
      survey_index: number;
      end_epoch: number | null;
      valid: boolean;
    }>(
      `SELECT tx_hash, survey_index, end_epoch, valid FROM cip179_surveys
       WHERE NOT final AND (NOT valid OR end_epoch < $1) ORDER BY end_epoch LIMIT 50`,
      [indexedEpoch],
    );
    let finalized = 0;
    for (const s of due) {
      if (s.valid) {
        const point = await this.chain.firstTxOfEpoch(s.end_epoch + 1);
        if (point === null) continue;
        const responses = await this.db<{
          tx_hash: string;
          response_index: number;
          role: number;
          credential_kind: 0 | 1;
          credential_hash: string;
        }>(
          `SELECT tx_hash, response_index, role, credential_kind, credential_hash FROM cip179_responses
           WHERE survey_tx_hash = $1 AND survey_index = $2 AND role IS NOT NULL AND credential_hash IS NOT NULL`,
          [s.tx_hash, s.survey_index],
        );
        const held = new Map<string, boolean>();
        for (const r of responses) {
          const id = `${r.role}:${r.credential_kind}:${r.credential_hash}`;
          if (!held.has(id))
            held.set(
              id,
              await this.chain.roleHeld(
                r.role,
                { kind: r.credential_kind, hash: r.credential_hash },
                point,
                s.end_epoch,
              ),
            );
          await this.db(
            'UPDATE cip179_responses SET role_held_end_epoch = $3 WHERE tx_hash = $1 AND response_index = $2',
            [r.tx_hash, r.response_index, held.get(id)],
          );
        }
      }
      await this.db(
        'UPDATE cip179_surveys SET final = true, updated_at = now() WHERE tx_hash = $1 AND survey_index = $2',
        [s.tx_hash, s.survey_index],
      );
      this.touched.add(surveyKey(s.tx_hash, s.survey_index));
      finalized++;
    }
    return finalized;
  }

  /**
   * Step 13: the external presentation document, hash-checked; tallies never
   * depend on it. Called after the run commits, so slow fetches never hold the
   * run's transaction open. Returns the surveys checked.
   */
  async fetchContents(): Promise<number> {
    if (!this.fetchContent || this.options.contentFetchLimit <= 0) return 0;
    const due = await this.db<{
      tx_hash: string;
      survey_index: number;
      content_anchor_url: string;
      content_anchor_hash: string;
    }>(
      `SELECT tx_hash, survey_index, content_anchor_url, content_anchor_hash FROM cip179_surveys
       WHERE content_anchor_url IS NOT NULL AND (content_check IS NULL
         OR (content_check = 'unreachable' AND content_checked_at < now() - interval '1 hour'))
       ORDER BY slot LIMIT $1`,
      [this.options.contentFetchLimit],
    );
    let checked = 0;
    for (const s of due) {
      // A deferred or failed fetch leaves the survey unchecked for the next run.
      const result: Awaited<ReturnType<ContentFetch>> | null =
        await this.fetchContent(
          s.content_anchor_url,
          s.content_anchor_hash,
        ).catch((): null => null);
      if (!result) continue;
      await this.db(
        `UPDATE cip179_surveys SET content_check = $3, content_json = $4, content_checked_at = now()
         WHERE tx_hash = $1 AND survey_index = $2`,
        [
          s.tx_hash,
          s.survey_index,
          result.check,
          result.check === 'match'
            ? JSON.stringify(storable(result.json))
            : null,
        ],
      );
      checked++;
    }
    return checked;
  }

  /** Steps 2, 5 to 11 for one survey, from stored facts. */
  async recompute(key: string) {
    const [txHash, index] = splitKey(key);
    const [survey] = await this.db<{
      valid: boolean;
      end_epoch: number;
      eligible_roles: number[];
      submission_mode: number;
      owner_hash: string | null;
      final: boolean;
      slot: string;
    }>(
      `SELECT valid, end_epoch, eligible_roles, submission_mode, owner_hash, final, slot::text
       FROM cip179_surveys WHERE tx_hash = $1 AND survey_index = $2`,
      [txHash, index],
    );

    const cancellations = await this.db<{
      tx_hash: string;
      cancel_index: number;
      slot: string;
      epoch: number;
      owner_proven: boolean;
    }>(
      `SELECT tx_hash, cancel_index, slot::text, epoch, owner_proven FROM cip179_cancellations
       WHERE survey_tx_hash = $1 AND survey_index = $2 ORDER BY slot, tx_index, cancel_index`,
      [txHash, index],
    );
    let cancelledBy: { tx_hash: string; slot: string } | null = null;
    for (const c of cancellations) {
      const reason = cancellationProblem(c, survey);
      if (!reason && !cancelledBy) cancelledBy = c;
      await this.db(
        'UPDATE cip179_cancellations SET valid = $3, invalid_reason = $4 WHERE tx_hash = $1 AND cancel_index = $2',
        [c.tx_hash, c.cancel_index, reason === null, reason],
      );
    }
    if (survey)
      await this.db(
        `UPDATE cip179_surveys SET cancelled_tx_hash = $3, cancelled_slot = $4, updated_at = now()
         WHERE tx_hash = $1 AND survey_index = $2`,
        [
          txHash,
          index,
          cancelledBy?.tx_hash ?? null,
          cancelledBy?.slot ?? null,
        ],
      );

    let state: SurveyState | null = null;
    if (survey) {
      const definitionRow = await this.db<{ cbor: string }>(
        'SELECT cbor FROM cip179_payloads WHERE tx_hash = $1 AND label = $2',
        [txHash, CIP179_LABEL],
      );
      const item = definitionRow[0]
        ? decodePayload(decodeCbor(Buffer.from(definitionRow[0].cbor, 'hex')))
        : null;
      const definition = item?.tag === 0 ? item.items[index] : null;
      const links = await this.db<{ action: string }>(
        `SELECT action_tx_hash || '#' || action_index AS action FROM cip179_action_links
         WHERE valid AND survey_tx_hash = $1 AND survey_index = $2`,
        [txHash, index],
      );
      state = {
        txHash,
        valid: survey.valid && !!definition?.ok,
        cancelled: cancelledBy !== null,
        endEpoch: survey.end_epoch,
        eligibleRoles: survey.eligible_roles ?? [],
        sealed: survey.submission_mode === 1,
        questions: definition?.ok ? definition.value.questions : [],
        final: survey.final,
        linkedActions: new Set(links.map((l) => l.action)),
      };
    }

    const responses = await this.db<{
      tx_hash: string;
      response_index: number;
      slot: string;
      tx_index: number;
      epoch: number;
      role: number | null;
      credential_kind: number | null;
      credential_hash: string | null;
      malformed_reason: 'malformed' | 'unsupported_version' | null;
      sealed_answers: string | null;
      signer_proof: 'required_signers' | 'native_script' | null;
      vote_actions: string[];
      role_held: boolean | null;
      role_held_end_epoch: boolean | null;
      counted: boolean;
      exclusion_reason: string | null;
      proof: string | null;
      is_latest: boolean;
      phase: string;
    }>(
      `SELECT tx_hash, response_index, slot::text, tx_index, epoch, role, credential_kind, credential_hash,
         malformed_reason, sealed_answers, signer_proof, vote_actions, role_held, role_held_end_epoch,
         counted, exclusion_reason, proof, is_latest, phase
       FROM cip179_responses WHERE survey_tx_hash = $1 AND survey_index = $2`,
      [txHash, index],
    );
    const payloads = new Map<string, ReturnType<typeof decodePayload>>();
    const stored = await this.db<{ tx_hash: string; cbor: string }>(
      'SELECT tx_hash, cbor FROM cip179_payloads WHERE label = $1 AND tx_hash = ANY($2)',
      [CIP179_LABEL, [...new Set(responses.map((r) => r.tx_hash))]],
    );
    for (const p of stored)
      payloads.set(
        p.tx_hash,
        decodePayload(decodeCbor(Buffer.from(p.cbor, 'hex'))),
      );
    const decided: (ChainPosition & {
      row: (typeof responses)[number];
      decision: Decision;
      counted: boolean;
      role: number | null;
      credential: string | null;
    })[] = [];
    for (const r of responses) {
      const p = payloads.get(r.tx_hash);
      const item = p?.tag === 1 ? p.items[r.response_index] : null;
      const value = item?.ok ? item.value : null;
      const decision = decide(
        {
          txHash: r.tx_hash,
          epoch: r.epoch,
          malformedReason: r.malformed_reason ?? (value ? null : 'malformed'),
          role: r.role,
          answers: value?.answers ?? null,
          sealed: r.sealed_answers !== null,
          signerProof: r.signer_proof,
          voteActions: r.vote_actions ?? [],
          roleHeld: r.role_held,
          roleHeldEndEpoch: r.role_held_end_epoch,
          surveyTxHash: txHash,
        },
        state,
      );
      decided.push({
        row: r,
        decision,
        counted: decision.counted,
        role: r.role,
        slot: BigInt(r.slot),
        txIndex: r.tx_index,
        responseIndex: r.response_index,
        credential: r.credential_hash
          ? `${r.credential_kind}:${r.credential_hash}`
          : null,
      });
    }
    const newest = newestCounted(decided);
    const phase = state?.final ? 'final' : 'provisional';
    for (const d of decided) {
      const { row, decision } = d;
      const latest = newest.has(d);
      // Most runs change few decisions; write only those.
      if (
        row.counted === decision.counted &&
        row.exclusion_reason === decision.reason &&
        row.proof === decision.proof &&
        row.is_latest === latest &&
        row.phase === phase
      )
        continue;
      await this.db(
        `UPDATE cip179_responses SET counted = $3, exclusion_reason = $4, proof = $5, is_latest = $6, phase = $7,
           decided_at = now() WHERE tx_hash = $1 AND response_index = $2`,
        [
          row.tx_hash,
          row.response_index,
          decision.counted,
          decision.reason,
          decision.proof,
          latest,
          phase,
        ],
      );
    }
  }

  /** The newest valid announcement per credential (#578). */
  private async recomputeNoteKeys(credentialHash: string) {
    await this.db(
      `WITH newest AS (SELECT tx_hash, announcement_index FROM note_key_announcements
         WHERE credential_hash = $1 AND valid ORDER BY slot DESC, tx_index DESC, announcement_index DESC LIMIT 1)
       UPDATE note_key_announcements n SET is_latest = EXISTS (SELECT 1 FROM newest w
         WHERE w.tx_hash = n.tx_hash AND w.announcement_index = n.announcement_index)
       WHERE n.credential_hash = $1`,
      [credentialHash],
    );
  }
}
