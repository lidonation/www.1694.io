import { z } from 'zod';

/**
 * GET /constitution (#602) and the Constitution page's view of it (spec 13
 * §7.1). Only the ledger decides which version is in force: when it cannot be
 * reached (`unavailable`) or holds a constitution the index has not matched
 * (`unmatched`), no version is in force on the page, the history keeps its
 * order and an address's `?version=` is kept. Nothing falls back to the newest
 * row or to another network.
 */
const text = z.string().trim().min(1);
const epoch = z.number().int().nonnegative().nullable();
const anchor = z.object({ url: text, hash: text });

export const constitutionVersionSchema = z.object({
  id: text.max(128),
  name: text,
  status: z.enum([
    'in_force',
    'replaced',
    'not_ratified',
    'proposed',
    'unknown',
  ]),
  actionId: text.nullable(),
  transactionReference: text.nullable(),
  submittedEpoch: epoch,
  submittedAt: z.string().nullable(),
  ratifiedEpoch: epoch,
  enteredForceEpoch: epoch,
  leftForceEpoch: epoch,
  expiryEpoch: epoch,
  droppedEpoch: epoch,
  anchor: anchor.nullable(),
  guardrailsScriptHash: text.nullable(),
});

export const constitutionHistorySchema = z
  .object({
    network: z.enum(['mainnet', 'preview']),
    ledgerStatus: z.enum(['matched', 'unmatched', 'unavailable']),
    inForceVersionId: text.nullable(),
    ledgerConstitution: z
      .object({ anchor, guardrailsScriptHash: text.nullable() })
      .nullable(),
    versions: z.array(constitutionVersionSchema),
  })
  .superRefine((history, ctx) => {
    const ids = history.versions.map((version) => version.id);
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: 'custom', message: 'duplicate version id' });
    const matched = history.ledgerStatus === 'matched';
    const current = history.inForceVersionId;
    if (matched ? current === null || !ids.includes(current) : current !== null)
      ctx.addIssue({
        code: 'custom',
        message: 'inForceVersionId contradicts ledgerStatus',
      });
    // #602: only an unanswered ledger has no constitution to report.
    if (
      (history.ledgerStatus === 'unavailable') !==
      (history.ledgerConstitution === null)
    )
      ctx.addIssue({
        code: 'custom',
        message: 'ledgerConstitution contradicts ledgerStatus',
      });
  });

export type ConstitutionVersion = z.infer<typeof constitutionVersionSchema>;
export type ConstitutionHistory = z.infer<typeof constitutionHistorySchema>;
export type UnresolvedLedger = 'unavailable' | 'unmatched';
export type ConstitutionRowStatus =
  Exclude<ConstitutionVersion['status'], 'unknown'> | 'unconfirmed';

export interface ConstitutionHistoryRow {
  id: string;
  name: string;
  /** `in_force` only for the version the ledger confirmed. */
  status: ConstitutionRowStatus;
  inForce: boolean;
  reading: boolean;
  /** "Compare with the version in force": only when one is confirmed. */
  compareWithCurrent: boolean;
  /** "Read this version": the confirmed version is the page without a query. */
  readHref: string;
}

export interface ConstitutionView {
  notice: UnresolvedLedger | null;
  currentId: string | null;
  /** The version whose card and text are shown; null shows only the notice and the history. */
  selectedId: string | null;
  explicitSelection: boolean;
  /** "In force since epoch …", "Version in force", Read the version in force and comparisons against it. */
  showCurrentClaims: boolean;
  rows: ConstitutionHistoryRow[];
}

/** A row is In force only when the ledger matched it; an unconfirmed claim or an enactment not known to be replaced reads "Status not confirmed". */
function rowStatus(
  version: ConstitutionVersion,
  inForce: boolean,
): ConstitutionRowStatus {
  if (inForce) return 'in_force';
  if (version.status === 'in_force' || version.status === 'unknown')
    return 'unconfirmed';
  return version.status;
}

export function constitutionView(
  history: ConstitutionHistory,
  requestedVersion: string | null | undefined,
): ConstitutionView {
  const currentId =
    history.ledgerStatus === 'matched' ? history.inForceVersionId : null;
  const explicitSelection = history.versions.some(
    (version) => version.id === requestedVersion,
  );
  const selectedId =
    explicitSelection && requestedVersion ? requestedVersion : currentId;
  return {
    notice: history.ledgerStatus === 'matched' ? null : history.ledgerStatus,
    currentId,
    selectedId,
    explicitSelection,
    showCurrentClaims: currentId !== null,
    rows: history.versions.map((version) => {
      const inForce = version.id === currentId;
      return {
        id: version.id,
        name: version.name,
        status: rowStatus(version, inForce),
        inForce,
        reading: version.id === selectedId,
        compareWithCurrent: currentId !== null && !inForce,
        readHref: inForce ? '?' : `?version=${encodeURIComponent(version.id)}`,
      };
    }),
  };
}

export type LedgerRetryOutcome = 'recovered' | UnresolvedLedger | 'failed';

/**
 * Try again replaces the history only with an answer for the same network;
 * a failed request keeps the list the reader has. The address, and so the
 * chosen version, is not touched.
 */
export function retryLedger(
  previous: ConstitutionHistory,
  next: ConstitutionHistory | undefined,
): { outcome: LedgerRetryOutcome; history: ConstitutionHistory } {
  if (!next || next.network !== previous.network)
    return { outcome: 'failed', history: previous };
  return {
    outcome: next.ledgerStatus === 'matched' ? 'recovered' : next.ledgerStatus,
    history: next,
  };
}

export function ledgerNoticeMessages(status: UnresolvedLedger) {
  return {
    title: `constitution.ledger.${status}.title`,
    body: `constitution.ledger.${status}.body`,
    checkedAgain: `constitution.ledger.${status}.checkedAgain`,
  } as const;
}
