import { z } from 'zod';
import type { DraftOwner } from './accountDrafts';
import type { ProfileDraftScope } from './profileDraft';
import {
  findReceipt,
  saveReceipt,
  transactionPath,
} from './transactions/receipts';
import {
  PROFILE_OPERATION_STATES,
  type ProfileOperation,
  type ProfileOperationEvent,
  type ProfileOperationState,
} from './profileOperation.types';

const hash = z.string().regex(/^[a-f0-9]{64}$/i);
const schema = z
  .object({
    version: z.literal(1),
    id: z.string().min(1),
    stakeAddress: z.string().min(1),
    drepId: z.string().min(1),
    network: z.number().int(),
    url: z.string().min(1),
    metadataHash: hash,
    draftSavedAt: z.number(),
    draftRevision: z.string().optional(),
    startedAt: z.number(),
    updatedAt: z.number(),
    state: z.enum(PROFILE_OPERATION_STATES),
    txHash: hash.optional(),
  })
  .strict()
  .refine(
    (op) =>
      !['submitted', 'timedOut', 'confirmed', 'published'].includes(op.state) ||
      !!op.txHash,
  );
export const PROFILE_CONFIRMATION_WINDOW = 5 * 60 * 1000;
/** Terminal receipts are removed lazily after this long; unresolved ones never expire. */
export const PROFILE_RECEIPT_RETENTION = 30 * 24 * 60 * 60 * 1000;
const AWAITING_STATES: readonly ProfileOperationState[] = [
  'submitted',
  'timedOut',
  'confirmed',
];
/** A sent transaction whose confirmation or publication is still being reconciled. */
export const awaitingProfileOperation = (
  op: ProfileOperation | null | undefined,
): op is ProfileOperation & { txHash: string } =>
  !!op?.txHash && AWAITING_STATES.includes(op.state);
/** Sent, and not seen on chain yet. */
const onItsWay = (
  op: ProfileOperation | null | undefined,
): op is ProfileOperation & { txHash: string } =>
  !!op?.txHash && (op.state === 'submitted' || op.state === 'timedOut');

/**
 * The confirmation page of an update on its way, with its receipt saved for the
 * tracker. Undefined once it is on chain, or when it was never sent.
 */
export function followProfileOperation(
  op: ProfileOperation | null | undefined,
): string | undefined {
  if (!onItsWay(op)) return undefined;
  const { txHash, drepId, stakeAddress, network } = op;
  if (!findReceipt(txHash))
    saveReceipt({
      transactions: [{ hash: txHash }],
      subject: { kind: 'profile', drepId, stakeAddress, network },
    });
  return transactionPath(txHash);
}
export const profileOperationSelectionKey = (owner: DraftOwner) =>
  `profile-operation-selection:1:${owner.network}:${owner.stakeAddress}`;
export const profileOperationKey = (scope: ProfileDraftScope) =>
  `profile-operation:1:${scope.network}:${scope.stakeAddress}:${scope.drepId}`;
export const unresolvedProfileOperation = (op: ProfileOperation) =>
  ['waiting', 'submitted', 'timedOut', 'confirmed'].includes(op.state);

export function readProfileOperation(
  scope: ProfileDraftScope,
): ProfileOperation | null {
  const raw = localStorage.getItem(profileOperationKey(scope));
  if (!raw) return null;
  const op = schema.parse(JSON.parse(raw));
  if (
    op.stakeAddress !== scope.stakeAddress ||
    op.network !== scope.network ||
    op.drepId !== scope.drepId
  )
    throw new Error('Operation scope mismatch');
  if (
    !unresolvedProfileOperation(op) &&
    Date.now() - op.updatedAt > PROFILE_RECEIPT_RETENTION
  ) {
    localStorage.removeItem(profileOperationKey(scope));
    return null;
  }
  return op;
}
export function writeProfileOperation(op: ProfileOperation) {
  localStorage.setItem(
    profileOperationKey(op),
    JSON.stringify(schema.parse(op)),
  );
  window.dispatchEvent(new Event('profile-operation'));
}
export function beginProfileOperation(
  scope: ProfileDraftScope,
  anchor: { url: string; hash: string },
  draftSavedAt: number,
  draftRevision?: string,
): ProfileOperation {
  const previous = readProfileOperation(scope);
  if (
    previous &&
    unresolvedProfileOperation(previous) &&
    previous.state !== 'waiting'
  )
    throw new Error('Reconcile the existing transaction first');
  const op: ProfileOperation = {
    ...scope,
    version: 1,
    id: crypto.randomUUID(),
    url: anchor.url,
    metadataHash: anchor.hash,
    draftSavedAt,
    ...(draftRevision ? { draftRevision } : {}),
    startedAt: Date.now(),
    updatedAt: Date.now(),
    state: 'waiting',
  };
  localStorage.setItem(
    profileOperationSelectionKey(scope),
    JSON.stringify(scope.drepId),
  );
  writeProfileOperation(op);
  return op;
}
export function transitionProfileOperation(
  op: ProfileOperation,
  event: ProfileOperationEvent,
  now = Date.now(),
): ProfileOperation {
  const beforeSend = op.state === 'waiting' && !op.txHash;
  let allowed = false;
  switch (event.state) {
    case 'submitted':
      allowed = beforeSend;
      break;
    case 'declined':
    case 'failed':
    case 'blocked':
      allowed = beforeSend;
      break;
    case 'timedOut':
      allowed = op.state === 'submitted';
      break;
    case 'confirmed':
      allowed = op.state === 'submitted' || op.state === 'timedOut';
      break;
    case 'published':
      allowed = op.state === 'confirmed';
      break;
    case 'rejected':
    case 'expired':
      allowed =
        event.verified === true &&
        ['waiting', 'submitted', 'timedOut'].includes(op.state);
      break;
  }
  return allowed
    ? {
        ...op,
        state: event.state,
        updatedAt: now,
        ...(event.state === 'submitted' ? { txHash: event.txHash } : {}),
      }
    : op;
}
export function updateProfileOperation(
  op: ProfileOperation,
  event: ProfileOperationEvent,
  now = Date.now(),
) {
  const current = readProfileOperation(op);
  if (!current || current.id !== op.id) throw new Error('Operation changed');
  const next = transitionProfileOperation(current, event, now);
  if (next !== current) writeProfileOperation(next);
  return next;
}
export async function withProfileSigningLock<T>(
  scope: ProfileDraftScope,
  action: () => Promise<T>,
): Promise<T> {
  if (!navigator.locks) throw new Error('Safe signing requires browser locks');
  return navigator.locks.request(
    profileOperationKey(scope),
    { ifAvailable: true },
    async (lock) => {
      if (!lock) throw new Error('Signing already open');
      return action();
    },
  );
}
export async function reconcileProfileOperation(
  scope: ProfileDraftScope,
  sources: {
    chain: (hash: string) => Promise<unknown>;
    metadata: (id: string) => Promise<string | null>;
  },
  now = Date.now(),
) {
  let op = readProfileOperation(scope);
  if (!awaitingProfileOperation(op)) return op;
  try {
    if (op.state !== 'confirmed' && (await sources.chain(op.txHash)) === true)
      op = updateProfileOperation(op, { state: 'confirmed' }, now);
    if (
      op.state === 'confirmed' &&
      (await sources.metadata(op.drepId))?.toLowerCase() ===
        op.metadataHash.toLowerCase()
    )
      op = updateProfileOperation(op, { state: 'published' }, now);
  } catch {
    // Unavailable chain/indexer responses prove neither rejection nor publication.
  }
  if (
    op.state === 'submitted' &&
    now - op.updatedAt >= PROFILE_CONFIRMATION_WINDOW
  )
    op = updateProfileOperation(op, { state: 'timedOut' }, now);
  return op;
}
