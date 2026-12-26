import { z } from 'zod';
import type { GatewayAction } from 'src/governance/gateway-actions';
import { coldCip129 } from 'src/governance/committee-roster';
import type { ActionForceState } from './governance-action-record.types';

/** The ledger enacts an action only on top of the last enacted one of its chain. */
const chains = [
  ['new_constitution'],
  ['hard_fork_initiation'],
  ['parameter_change'],
  ['new_committee', 'no_confidence'],
];

/** The kinds that share a chain with `type`; undefined for a kind without one. */
export const chainOf = (type: string) =>
  chains.find((kinds) => kinds.includes(type));

/** What an enacted action put in force, and what it took over from earlier ones. */
export interface ActionChange {
  action: GatewayAction;
  sets: ReadonlySet<string>;
  ends: ReadonlySet<string> | 'everything';
}

const credential = z.union([
  z.strictObject({ keyHash: z.string().regex(/^[0-9a-f]{56}$/) }),
  z.strictObject({ scriptHash: z.string().regex(/^[0-9a-f]{56}$/) }),
]);
const committeeBody = z.object({
  tag: z.literal('UpdateCommittee'),
  contents: z.tuple([
    z.unknown(),
    z.array(credential),
    z.record(
      z.string().regex(/^(key|script)Hash-[0-9a-f]{56}$/),
      z.number().int().nonnegative(),
    ),
    z.unknown(),
  ]),
});

const QUORUM = 'quorum';
/** All of an action that is replaced only as a whole. */
const WHOLE = 'whole';

/** A committee update from its on-chain body; members go by their CIP-129 cold ID. */
export function committeeChange(
  action: GatewayAction,
  body: unknown,
): ActionChange {
  const [, removed, added] = committeeBody.parse(body).contents;
  const seated = Object.keys(added).map((key) => {
    const [kind, hash] = key.split('-');
    return coldCip129(hash, kind === 'scriptHash');
  });
  const unseated = removed.map((member) =>
    'keyHash' in member
      ? coldCip129(member.keyHash, false)
      : coldCip129(member.scriptHash, true),
  );
  return {
    action,
    sets: new Set([QUORUM, ...seated]),
    // A new committee also ends the motion of no confidence before it.
    ends: new Set([WHOLE, QUORUM, ...seated, ...unseated]),
  };
}

export function parameterChange(
  action: GatewayAction,
  parameters: string[],
): ActionChange {
  if (!parameters.length) throw new Error('Parameter change sets nothing');
  const changed = new Set(parameters);
  return { action, sets: changed, ends: changed };
}

/** A constitution, a hard fork or a motion of no confidence replaces all before it. */
export const wholeChange = (action: GatewayAction): ActionChange => ({
  action,
  sets: new Set([WHOLE]),
  ends: 'everything',
});

/** What of `sets` is left after `changes`, whose order does not matter. */
function left(sets: ReadonlySet<string>, changes: ActionChange[]) {
  return new Set(
    [...sets].filter(
      (part) =>
        !changes.some(({ ends }) => ends === 'everything' || ends.has(part)),
    ),
  );
}

export interface ChainForce {
  state: ActionForceState;
  /** The parts still in force; for a committee update, its members and quorum. */
  remaining: ReadonlySet<string>;
  replacedBy: GatewayAction[];
  replaces: Array<{ action: GatewayAction; effect: 'repeals' | 'amends' }>;
}

/**
 * Whether `subject` still applies, given every enacted action of its chain. A
 * change is null when it could not be read. Null when the order or a needed
 * change is unknown: never a guess that the action is in force.
 */
export function chainForce(
  subject: GatewayAction,
  enacted: Array<{ action: GatewayAction; change: ActionChange | null }>,
): ChainForce | null {
  const byEpoch = new Map<number, typeof enacted>();
  for (const entry of enacted) {
    const epoch = entry.action.enacted_epoch;
    if (epoch === null) continue;
    byEpoch.set(epoch, [...(byEpoch.get(epoch) ?? []), entry]);
  }
  const epochs = [...byEpoch.keys()].sort((a, b) => a - b);

  /** Follows one action through the later epochs, up to `last`. */
  const follow = (start: number, last: number) => {
    const entries = byEpoch.get(start) ?? [];
    // Two enactments in one epoch have no order we can read.
    const change = entries.length === 1 ? entries[0].change : null;
    if (!change) return null;
    let remaining: ReadonlySet<string> = change.sets;
    const replacedBy: GatewayAction[] = [];
    for (const epoch of epochs) {
      if (epoch <= start || epoch > last) continue;
      const changes = (byEpoch.get(epoch) ?? []).map((entry) => entry.change);
      if (!changes.every((later) => later !== null)) return null;
      replacedBy.push(
        ...changes
          .filter((later) => left(remaining, [later]).size < remaining.size)
          .map((later) => later.action),
      );
      remaining = left(remaining, changes);
    }
    return { change, remaining, replacedBy };
  };

  const at = subject.enacted_epoch;
  if (at === null) return null;
  const now = follow(at, Infinity);
  if (now?.change.action.id !== subject.id) return null;

  const replaces: ChainForce['replaces'] = [];
  for (const epoch of epochs) {
    if (epoch >= at) break;
    const earlier = follow(epoch, at);
    if (earlier?.replacedBy.some(({ id }) => id === subject.id))
      replaces.push({
        action: earlier.change.action,
        effect: earlier.remaining.size ? 'amends' : 'repeals',
      });
  }

  let state: ActionForceState = 'partially_in_force';
  if (now.remaining.size === 0) state = 'not_in_force';
  else if (now.remaining.size === now.change.sets.size) state = 'in_force';
  return {
    state,
    remaining: now.remaining,
    replacedBy: now.replacedBy,
    replaces,
  };
}
