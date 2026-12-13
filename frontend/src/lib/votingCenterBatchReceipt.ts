import { z } from 'zod';
import type { FeeState } from '@/lib/cardano/votingCenterFees';

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const receipt = z.object({
  savedAt: z.number().int().positive(),
  progress: z.object({
    witnesses: z.number().int().nonnegative(),
    groups: z
      .array(
        z.object({
          hash,
          count: z.number().int().positive(),
          outcome: z.enum([
            'ready',
            'signed',
            'pending',
            'confirmed',
            'declined',
            'rejected',
            'failed',
            'timedOut',
            'held',
            'notSent',
          ]),
          block: z
            .object({ hash, height: z.number().int().nonnegative().optional() })
            .optional(),
        }),
      )
      .min(1)
      .max(100),
  }),
});
export type BatchProgress = z.infer<typeof receipt>['progress'];
export type BatchOutcome = BatchProgress['groups'][number]['outcome'];
const key = (network: string, credential: string) =>
  `1694.votingCenter.batch.v1:${network}:${credential}`;
const retention = 24 * 60 * 60_000;

function readSavedBatchReceipt(
  network: string,
  credential: string,
  now = Date.now(),
) {
  try {
    const id = key(network, credential);
    const parsed = receipt.safeParse(
      JSON.parse(localStorage.getItem(id) ?? 'null'),
    );
    if (!parsed.success) return null;
    const { savedAt } = parsed.data;
    if (savedAt > now || now - savedAt >= retention) {
      localStorage.removeItem(id);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

const restoredProgress = ({ progress }: z.infer<typeof receipt>) => ({
  ...progress,
  groups: progress.groups.map((group) =>
    group.outcome === 'ready' ||
    group.outcome === 'signed' ||
    group.outcome === 'held'
      ? { ...group, outcome: 'notSent' as const }
      : group,
  ),
});

export function readBatchReceipt(
  network: string,
  credential: string,
  now = Date.now(),
) {
  const saved = readSavedBatchReceipt(network, credential, now);
  return saved && restoredProgress(saved);
}

export async function recoverBatchReceipt(
  network: string,
  credential: string,
  read: (hash: string) => Promise<FeeState>,
) {
  const saved = readSavedBatchReceipt(network, credential);
  if (!saved) return null;
  const progress = await refreshBatchReceipt(restoredProgress(saved), read);
  const current = readSavedBatchReceipt(network, credential);
  // A signing task or another tab may have replaced this receipt during the lookup.
  if (JSON.stringify(current) !== JSON.stringify(saved))
    return current && restoredProgress(current);
  try {
    localStorage.setItem(
      key(network, credential),
      JSON.stringify({ savedAt: saved.savedAt, progress }),
    );
  } catch {
    // Keep the refreshed result in this tab when storage becomes unavailable.
  }
  return progress;
}

export function writeBatchReceipt(
  network: string,
  credential: string,
  progress: BatchProgress,
) {
  const previous = readBatchReceipt(network, credential);
  const sameBatch =
    previous?.groups.length === progress.groups.length &&
    previous.groups.every((group, i) => group.hash === progress.groups[i].hash);
  if (
    !sameBatch &&
    !progress.groups.some(
      ({ outcome }) =>
        outcome === 'pending' ||
        outcome === 'confirmed' ||
        outcome === 'timedOut',
    )
  )
    return;
  try {
    localStorage.setItem(
      key(network, credential),
      JSON.stringify({ savedAt: Date.now(), progress }),
    );
  } catch {
    // The open tab still has progress if storage is blocked.
  }
}

export async function refreshBatchReceipt(
  progress: BatchProgress,
  read: (hash: string) => Promise<FeeState>,
): Promise<BatchProgress> {
  return {
    ...progress,
    groups: await Promise.all(
      progress.groups.map(async (group) => {
        if (group.outcome !== 'pending' && group.outcome !== 'timedOut')
          return group;
        const status = await read(group.hash).catch(() => undefined);
        if (status?.txHash !== group.hash) return group;
        if (status.state === 'confirmed')
          return { ...group, outcome: 'confirmed', block: status.block };
        if (status.state === 'expired')
          return { ...group, outcome: 'timedOut' };
        if (status.state === 'rejected')
          return { ...group, outcome: 'rejected' };
        return group;
      }),
    ),
  };
}
