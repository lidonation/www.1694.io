import { longDate, type Writes } from './reviewCopy';
import type {
  EntityDecisionTarget,
  ReviewEntityRow,
} from '@/services/requests/reviewEntities';

export const entityUndoLabels = {
  revoke: {
    confirm: 'Revoke link',
    keep: 'Keep link',
    done: 'Link revoked',
    trigger: 'Revoke',
  },
  remove: {
    confirm: 'Remove manager',
    keep: 'Keep manager',
    done: 'Manager removed',
    trigger: 'Remove manager',
  },
  untie: {
    confirm: 'Untie action',
    keep: 'Keep tied',
    done: 'Action untied',
    trigger: 'Untie',
  },
  unlink: {
    confirm: 'Unlink DRep',
    keep: 'Keep linked',
    done: 'DRep unlinked',
    trigger: 'Unlink',
  },
};
const waitingNouns = {
  claims: ['claim', 'claims'],
  changes: ['change waiting', 'changes waiting'],
  ties: ['tie', 'ties'],
} as const;
/** The look-up's Waiting column: "1 claim · 2 ties", or a dash when nothing waits. */
export function entityWaitingLabel(waiting: ReviewEntityRow['waiting']) {
  return (
    (Object.keys(waitingNouns) as (keyof typeof waitingNouns)[])
      .filter((queue) => waiting[queue] > 0)
      .map(
        (queue) =>
          `${waiting[queue]} ${waitingNouns[queue][waiting[queue] === 1 ? 0 : 1]}`,
      )
      .join(' · ') || '—'
  );
}
export const entityUndoIntros = {
  revoke:
    'The link leaves the public profile at once. The Record keeps when, and your reason. The managers are told.',
  remove:
    'This manager loses Edit details and Linked wallets at once. Their links stay until withdrawn or revoked.',
  untie:
    'The action leaves the profile at once, and its page names no entity. It stays untied: reading the action’s metadata again will not tie it back. A wallet link that names this action stays until it is revoked.',
  unlink:
    'The DRep leaves the profile at once, and its own page no longer names this entity. It stays unlinked: a later import of the public record will not link it again.',
};

/** Board wording at revision 98; only the private notice ever names a removed manager. */
export function entityUndoWrites(
  kind: EntityDecisionTarget['kind'],
  label: string,
  entity: string,
  reason: string,
  last: boolean,
  today: Date,
): Writes {
  const date = longDate(today);
  const text = reason.trim() || '…';
  const record = (words: string) => [`${date} · ${words} · By Lido Nation`];
  if (kind === 'revoke')
    return {
      record: record(
        `Link revoked by Lido Nation: ${label}. Reason: “${text}”`,
      ),
      told: [
        {
          who: 'Each manager is told',
          words: `Revoked by Lido Nation on ${date}. The reason: “${text}”`,
        },
      ],
    };
  if (kind === 'untie')
    return {
      record: record(
        `Governance action “${label}” no longer tied to this entity. Reason: “${text}”`,
      ),
      told: [
        {
          who: 'Each manager is told',
          words: `The action “${label}” is no longer listed on your profile: untied by Lido Nation on ${date}. The reason: “${text}” If this is wrong, raise a dispute.`,
        },
      ],
    };
  if (kind === 'unlink')
    return {
      record: record(
        `DRep ${label} no longer linked to this entity. Reason: “${text}”`,
      ),
      told: [],
    };
  const told = [
    {
      who: 'The removed manager is told',
      words: `You no longer manage ${entity}: removed by Lido Nation on ${date}. The reason: “${text}” If this is wrong, raise a dispute.`,
    },
  ];
  if (!last)
    told.push({
      who: 'Each other manager is told',
      words: `A manager of ${entity} was removed by Lido Nation on ${date}.`,
    });
  return {
    record: record(
      last
        ? 'The last manager was removed by Lido Nation: the profile is not claimed'
        : 'A manager was removed by Lido Nation',
    ),
    told,
  };
}
