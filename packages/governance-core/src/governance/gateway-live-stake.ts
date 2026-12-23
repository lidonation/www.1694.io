import { z } from 'zod';
import type { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { snapshotDrepAlias } from './delegator-stake.sql';
import { lovelaceAsAdaOrNull } from './drep-stake.util';

const lovelace = z.string().regex(/^\d{1,20}$/);
const timestamp = z.iso.datetime({ offset: true });
const epoch = z.number().int().nonnegative();
const observed = z.object({ lovelace, as_of: timestamp });
export const liveStakeAmount = observed.extend({
  epoch,
  previous_epoch: observed.extend({ epoch }).optional(),
});
const projection = z.object({
  dreps: z.record(
    z
      .string()
      .regex(/^drep(?:1[a-z0-9]{53}|_always_(?:abstain|no_confidence))$/),
    liveStakeAmount,
  ),
  network_total: observed
    .extend({
      always_abstain_snapshot: z.object({ lovelace, epoch }).nullable(),
    })
    .nullable(),
});
type Projection = z.infer<typeof projection>;
type Gateway = Pick<BlockfrostService, 'readGatewayLiveStake'>;
const cache = new WeakMap<
  Gateway,
  { expiresAt: number; read: Promise<Projection | null> }
>();

export function loadLiveStake(gateway: Gateway): Promise<Projection | null> {
  const now = Date.now();
  const cached = cache.get(gateway);
  if (cached && cached.expiresAt > now) return cached.read;
  const read = Promise.resolve()
    .then(async () => {
      const parsed = projection.safeParse(
        await gateway.readGatewayLiveStake(AbortSignal.timeout(1500)),
      );
      return parsed.success ? parsed.data : null;
    })
    .catch(() => null);
  cache.set(gateway, { expiresAt: now + 30_000, read });
  return read;
}

export function liveStakeFor(data: Projection | null, id: string) {
  return data?.dreps[snapshotDrepAlias(id)] ?? null;
}

export function networkLiveStake(data: Projection | null) {
  const total = data?.network_total;
  if (!total) return { totalLiveStake: null };
  return {
    totalLiveStake: lovelaceAsAdaOrNull(total.lovelace),
    totalLiveStakeAsOf: total.as_of,
    totalLiveStakeAlwaysAbstainSnapshot: total.always_abstain_snapshot,
  };
}
