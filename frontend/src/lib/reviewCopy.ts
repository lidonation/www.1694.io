/**
 * The reviewer's screens are English only (spec 18 decision 13), so their words
 * live here rather than in the translated catalogs, with the English date forms
 * the boards draw. Words people are told mirror the API's English messages
 * (queue-backend `entity-message-copy.ts`); Record entries mirror `entityRecord.templates`.
 */
import type {
  Claim,
  Dispute,
  PlutusItem,
  ReviewChange,
  ReviewEntity,
  ReviewSection,
} from '@/services/requests/reviewer';

const utc = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options });
const short = utc({ day: 'numeric', month: 'short', year: 'numeric' });
const long = utc({ day: 'numeric', month: 'long', year: 'numeric' });
const time = utc({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const parse = (value: string | Date) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
/** "3 Dec 2026", as in the tables. */
export const shortDate = (value: string | Date) => {
  const date = parse(value);
  return date ? short.format(date) : '—';
};
/** "3 December 2026", as in an item and in the words people are told. */
export const longDate = (value: string | Date) => {
  const date = parse(value);
  return date ? long.format(date) : '—';
};
/** "3 Dec 2026, 11:42 UTC": the time is the server's, so it says which zone. */
export const shortDateTime = (value: string | Date) => {
  const date = parse(value);
  return date ? `${short.format(date)}, ${time.format(date)} UTC` : '—';
};

export const sectionLabels: Record<ReviewSection, string> = {
  claims: 'Claims',
  disputes: 'Disputes',
  changes: 'Changes waiting',
  plutus: 'Plutus scripts',
  ties: 'Ties',
  treasury: 'Treasury matches',
  kinds: 'Kinds of work',
  entities: 'Entities',
};
/** The sentence under each queue's name: what to check (spec 18 section 4). */
export const sectionIntros: Record<ReviewSection, string> = {
  claims:
    'A claim ties an account to an organisation. Read the email address and the published claim code yourself; signing in is never evidence. Oldest first; a claim waiting for its email address can be read but not decided.',
  disputes:
    'A dispute is never shown on the profile. Check it, change what needs changing in Entities, then close it with what you changed or with no change. The person who raised it is told in your words.',
  changes:
    'A new name, logo or website tells people who an entity is, so it shows only after you approve it. The old value stays on the profile until then. Decide each change on its own.',
  plutus:
    'The deposit of these actions returns to a script address. The transaction was found on chain, but only a person can tell whether the script lets the entity, and only the entity, spend from it. Publish the link or refuse it.',
  ties: 'A manager asks here to tie a governance action to their entity, to add work to its Body of work, or to remove a wrong link to an award. A person checks it before anything is published.',
  treasury:
    'Each enacted withdrawal is matched to the projects it paid, and the action page shows only what a person confirmed. Matching by title alone is often wrong, so check the contract or a payment first. Withdrawals with no match come first, oldest first.',
  kinds:
    'Each treasury project and each open request has one main kind of work: what most of the money pays for. Nobody else sees a kind before a person confirms it here. Review a new request within 3 working days. Those without a kind come first, oldest first.',
  entities:
    'Look up an entity to see its wallet links in force, its managers and the actions tied to it.',
};
/** Reserved placeholders for sections not yet implemented. */
export const unbuiltSections: Partial<
  Record<ReviewSection, { title: string; body: string }>
> = {
  entities: {
    title: 'The Entities look-up is not built yet',
    body: 'Revoking a link, removing a manager and untying an action open here once the look-up is built. Nothing was changed on this page.',
  },
};
export const emptyQueues: Record<
  'claims' | 'disputes' | 'changes' | 'plutus' | 'ties' | 'treasury' | 'kinds',
  { title: string; body: string }
> = {
  treasury: {
    title: 'No enacted withdrawal',
    body: 'A treasury withdrawal appears here once it is enacted. Only Mainnet withdrawals are matched.',
  },
  kinds: {
    title: 'No project or open request',
    body: 'A treasury project appears here once its contract is read, and a request once it is submitted. Only Mainnet has them.',
  },
  ties: {
    title: 'No tie is waiting',
    body: 'A request appears here when a manager asks to tie an action, suggests work or reports a wrong link. Nothing was refused or approved by leaving this page.',
  },
  claims: {
    title: 'No claim is waiting',
    body: 'A claim appears here when someone sends one from a profile. Nothing was declined or approved by leaving this page.',
  },
  disputes: {
    title: 'No dispute is waiting',
    body: 'Disputes arrive from the “Raise a dispute” link on every profile. Nobody needs an account to raise one.',
  },
  changes: {
    title: 'No change is waiting',
    body: 'A change to a name, logo or website appears here when a manager saves it. Description and social links show at once and never wait here.',
  },
  plutus: {
    title: 'No script is waiting',
    body: 'A link proved by a transaction from a script address appears here once the transaction is deep enough on chain.',
  },
};
/** Under every "We could not load …" title. */
export const loadFailedBody =
  'Nothing was changed. Try again; if it keeps failing, the service may be down.';
const listNames = {
  treasury: 'treasury matches',
  kinds: 'kinds of work',
  ties: 'Ties',
  claims: 'claims',
  disputes: 'disputes',
  changes: 'changes waiting',
  plutus: 'Plutus scripts',
} as const;
export const loadFailed = (section: keyof typeof listNames) => ({
  title: `We could not load the ${listNames[section]}`,
  body: loadFailedBody,
});
/** A later page that came back empty: the queue moved on while it was read. */
export const pastTheEnd = {
  title: 'Nothing more is waiting',
  body: 'Everything waiting is on the earlier pages.',
};
export { menuCopy } from './reviewMenuCopy';
/** "Claims, 4 waiting": the count is part of the link's name (spec 18 section 10). */
export const queueName = (section: ReviewSection, count?: number) =>
  count === undefined
    ? sectionLabels[section]
    : `${sectionLabels[section]}, ${count} waiting`;

const kinds: Record<string, string> = {
  organisation: 'Organisation',
  company: 'Company',
  open_source_project: 'Open-source project',
  dao: 'DAO',
  member_based_organisation: 'Member-based organisation',
  community_group: 'Community group',
  person: 'Person',
};
export const kindLabel = (kind: string) => kinds[kind] ?? 'Entity';
/** "Company · not claimed" or "Company · managed by 2 accounts". */
export const entityStatus = (entity: ReviewEntity) =>
  `${kindLabel(entity.kind)} · ${
    entity.managers
      ? `managed by ${entity.managers} account${entity.managers === 1 ? '' : 's'}`
      : 'not claimed'
  }`;

/** The five subjects of the public dispute form (spec 17 section 7.4). */
export const disputeSubjects: Record<Dispute['subject'], string> = {
  wrong_managers: 'The profile is managed by the wrong people',
  wrong_detail: 'A detail is wrong',
  wrong_wallet: 'A linked wallet should not be here',
  wrong_attribution: 'An action or proposal is tied to the wrong entity',
  other: 'Something else',
};

export const fieldNames: Record<ReviewChange['field'], string> = {
  name: 'Name',
  logo: 'Logo',
  website: 'Website',
};

/** A short reviewer address for a badge: "stake1u8rvq…q4lnz". */
export const shortStake = (value: string) =>
  value.length > 20 ? `${value.slice(0, 11)}…${value.slice(-5)}` : value;

/** The state badge on a claim, and the column of the Claims list. */
export function claimState(claim: Claim, reviewer: string | null) {
  if (claim.state === 'approved') return 'Approved';
  if (claim.state === 'declined') return 'Declined';
  if (!claim.emailConfirmedAt) return 'Waiting for the email';
  if (claim.state === 'submitted') return 'Submitted';
  if (!claim.reviewStartedBy) return 'In review';
  return claim.reviewStartedBy === reviewer
    ? 'In review · you'
    : `In review · started by ${shortStake(claim.reviewStartedBy)}`;
}

/** What the decision panel shows under "What this writes" (spec 18 section 8). */
export type Writes = {
  /** Entries added to the public Record; empty when the decision adds none. */
  record: string[];
  /** Said under the entries, or instead of them when there are none. */
  recordNote?: string;
  told: { who: string; words: string }[];
};
/** "Name, website and logo". */
export function joinAnd(items: string[]) {
  if (items.length < 2) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const quoted = (value: string) => `“${value.trim() || '…'}”`;
const nothing = 'Nothing.';

export type ClaimChoice = 'start_review' | 'approve' | 'decline';
export function claimWrites(
  claim: Claim,
  choice: ClaimChoice,
  reason: string,
  today: Date,
): Writes {
  const day = longDate(today);
  const { entity } = claim;
  if (choice === 'start_review')
    return {
      record: [],
      recordNote: nothing,
      told: [
        {
          who: 'The claimant is told',
          words: `Your claim is being checked. Started ${day}. A person at Lido Nation may write to you at ${claim.email}.`,
        },
      ],
    };
  if (choice === 'decline')
    return {
      record: [],
      recordNote: `Nothing. A declined claim is never public; the profile stays ${entity.managers ? 'as it is' : 'unclaimed'}.`,
      told: [
        {
          who: 'The claimant is told',
          words: `Your claim was declined on ${day}. The reason, in the reviewer’s words: ${quoted(reason)}. You can start a new claim, or ask for another look.`,
        },
      ],
    };
  const told = [
    {
      who: 'The claimant is told',
      words: `Your claim was approved on ${day}. You now manage this profile: add your details, then link a wallet if you want to.`,
    },
  ];
  if (!entity.managers)
    return {
      record: [
        `${day} · Claim approved: the profile is managed by the entity · By Lido Nation`,
      ],
      told,
    };
  return {
    record: [`${day} · A second manager was approved · By Lido Nation`],
    told: [
      ...told,
      {
        who:
          entity.managers === 1
            ? 'The first manager is told'
            : 'Each manager is told',
        words: `A second manager was approved for ${entity.name} on ${day}: ${claim.name}, ${claim.role}.`,
      },
    ],
  };
}

const disputeRecord =
  'Nothing. A dispute is never public; what you change because of it is recorded where you change it.';
export function disputeWrites(
  dispute: Dispute,
  changed: boolean,
  words: string,
  today: Date,
): Writes {
  const day = longDate(today);
  return {
    record: [],
    recordNote: disputeRecord,
    told: [
      {
        who: 'The person who raised it is told',
        words: changed
          ? `Your dispute about ${dispute.entity.name} was closed on ${day}. What changed: ${quoted(words)}.`
          : `Your dispute about ${dispute.entity.name} was closed on ${day} with no change: ${quoted(words)}.`,
      },
    ],
  };
}

export type ChangeChoice = { decision: 'approve' | 'refuse'; reason: string };
const value = (input: unknown) => (typeof input === 'string' ? input : null);
const hasLogo = (input: unknown) =>
  typeof input === 'object' &&
  input !== null &&
  typeof (input as { light?: unknown }).light === 'string';
export const refusedNote =
  'A refused change is not public: the Record lists only what changed on the profile.';
/** Changes not yet decided add nothing and are not mentioned. */
export function changesWrites(
  changes: ReviewChange[],
  choices: Partial<Record<string, ChangeChoice>>,
  today: Date,
): Writes {
  const day = longDate(today);
  const record: string[] = [];
  const words: string[] = [];
  let refused = false;
  for (const change of changes) {
    const choice = choices[change.id];
    if (!choice) continue;
    const field = fieldNames[change.field];
    if (choice.decision === 'refuse') {
      refused = true;
      words.push(
        `${field}: refused. The reason, in the reviewer’s words: ${quoted(choice.reason)}.`,
      );
      continue;
    }
    words.push(`${field}: approved, shows now.`);
    const old = value(change.oldValue);
    if (change.field === 'logo')
      record.push(
        `${day} · ${hasLogo(change.oldValue) ? 'Logo changed' : 'Logo added'} · By The entity`,
      );
    else if (change.field === 'name')
      record.push(
        `${day} · Name changed from ${old === null ? 'none' : `“${old}”`} to “${value(change.newValue) ?? ''}” · By The entity`,
      );
    else
      record.push(
        `${day} · Website changed from ${old ?? 'none'} to ${value(change.newValue) ?? ''} · By The entity`,
      );
  }
  let recordNote: string | undefined;
  if (!record.length)
    recordNote = refused ? `Nothing. ${refusedNote}` : nothing;
  else if (refused) recordNote = refusedNote;
  return {
    record,
    recordNote,
    told: words.length
      ? [{ who: 'The manager is told', words: words.join(' ') }]
      : [],
  };
}

/** "2 to approve, 1 to refuse". */
export function changesTotals(choices: (ChangeChoice | undefined)[]) {
  const approve = choices.filter((c) => c?.decision === 'approve').length;
  const refuse = choices.filter((c) => c?.decision === 'refuse').length;
  return `${approve} to approve, ${refuse} to refuse`;
}

/** A website's host without `www.`, as the API compares it with the claim's domain. */
export function websiteDomain(website: unknown) {
  if (typeof website !== 'string') return null;
  try {
    return new URL(website).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

export type LogoMeasure = {
  type: string;
  bytes: number;
  width: number;
  height: number;
};
/** "PNG, 512 × 512 px, 84 KB": measured from the file the reviewer's browser loads. */
export function logoLine(facts: LogoMeasure) {
  const type = facts.type
    .replace(/^image\//, '')
    .replace('svg+xml', 'svg')
    .toUpperCase();
  const size =
    facts.bytes >= 1024 * 1024
      ? `${(facts.bytes / 1024 / 1024).toFixed(1)} MB`
      : `${Math.max(1, Math.round(facts.bytes / 1024))} KB`;
  return `${type}, ${facts.width} × ${facts.height} px, ${size}`;
}

const plutusVersions: Record<PlutusItem['script']['version'], string> = {
  plutusV1: 'Plutus V1',
  plutusV2: 'Plutus V2',
  plutusV3: 'Plutus V3',
};
/** The script hash in full, then "Plutus V3 · 2,184 bytes". */
export const scriptLine = (script: PlutusItem['script']) =>
  [
    script.hash,
    plutusVersions[script.version],
    script.size === null
      ? null
      : `${new Intl.NumberFormat('en-GB').format(script.size)} bytes`,
  ]
    .filter(Boolean)
    .join(' · ');
/** "block 11,482,906 · position 3 · 3 Dec 2026, 14:08 UTC" */
export const blockLine = (transaction: PlutusItem['transaction']) =>
  [
    `block ${new Intl.NumberFormat('en-GB').format(transaction.blockHeight)}`,
    transaction.index === null ? null : `position ${transaction.index}`,
    shortDateTime(transaction.blockTime),
  ]
    .filter(Boolean)
    .join(' · ');
/** What to check (spec 18 section 5.4): three lines. */
export const plutusChecks = [
  'The script lets the entity’s own key, and no other, spend from the return address.',
  'The transaction spends from that address, or is signed as the script requires.',
  'The metadata names this action and the challenge issued to the manager.',
];
export type PlutusChoice = 'publish' | 'refuse';
export function plutusWrites(
  item: PlutusItem,
  choice: PlutusChoice,
  reason: string,
  today: Date,
): Writes {
  const day = longDate(today);
  if (choice === 'refuse')
    return {
      record: [],
      recordNote: 'Nothing. A refused link is never public.',
      told: [
        {
          who: 'The manager is told',
          words: `Proof failed. The reason, in the reviewer’s words: ${quoted(reason)}.`,
        },
      ],
    };
  return {
    record: [
      `${day} · Wallet linked: ${item.action.stakeAddress} controls the address the deposit of “${item.action.title ?? item.action.id}” returns to · proved by a transaction, checked by a person · By The entity`,
    ],
    told: [
      {
        who: 'The manager is told',
        words: `Your link was published on ${day}.`,
      },
    ],
  };
}
