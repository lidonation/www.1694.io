// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import en from '../../../messages/en.json';
import {
  changesTotals,
  changesWrites,
  claimState,
  claimWrites,
  disputeWrites,
  entityStatus,
  logoLine,
  longDate,
  plutusWrites,
  scriptLine,
  shortDate,
  shortDateTime,
} from '@/lib/reviewCopy';
import {
  changes,
  claim,
  dispute,
  inReview,
  openLedger,
  plutus,
  reviewer,
  unconfirmed,
} from '../fixtures/review';

import { tieWrites } from '@/lib/tieWrites';
import type {
  ReviewActionTie,
  ReviewWorkRequest,
} from '@/services/requests/actionTies';
const today = new Date('2026-12-05T12:00:00Z');
const [name, website, logo] = changes.changes;

/** The API's English messages (spec 18 section 8), read from the backend's copy. */
const apiCopy = Object.fromEntries(
  [
    ...readFileSync(
      resolve(
        __dirname,
        '../../../../queue-backend/src/mail/entity-message-copy.ts',
      ),
      'utf8',
    ).matchAll(/^ {2}(\w+):\s*'((?:[^'\\]|\\.)*)',?$/gm),
  ].map(([, key, text]) => [key, text.replace(/\\'/g, "'")]),
);
const told = (key: string, values: Record<string, string>) =>
  apiCopy[key]
    .split('\\n\\n')[0]
    .replace(/\{(\w+)\}/g, (_, field: string) => values[field]);
/** The boards set curly quotes; the API's copy uses straight ones. */
const plain = (text: string) => text.replace(/[“”]/g, '"').replace(/’/g, "'");
const record = (key: keyof typeof en.entityRecord.templates) =>
  `5 December 2026 · ${en.entityRecord.templates[key]}`;

describe('what each claim decision writes (spec 18 section 8)', () => {
  test('starting a review adds nothing and tells the claimant it is being checked', () => {
    const writes = claimWrites(claim, 'start_review', '', today);
    expect(writes.record).toEqual([]);
    expect(writes.recordNote).toBe('Nothing.');
    expect(writes.told).toEqual([
      {
        who: 'The claimant is told',
        words: told('claim_review_started', {
          date: '5 December 2026',
          email: 'amina@kijanilabs.example',
        }),
      },
    ]);
  });

  test('approving an unclaimed profile writes the approval, By Lido Nation', () => {
    const writes = claimWrites(inReview, 'approve', '', today);
    expect(writes.record).toEqual([
      `${record('claim_approved')} · By Lido Nation`,
    ]);
    expect(writes.told.map((t) => t.words)).toEqual([
      told('claim_approved', { date: '5 December 2026' }),
    ]);
  });

  test.each([
    [1, 'The first manager is told'],
    [3, 'Each manager is told'],
  ])(
    'approving with %i manager(s) records a second manager and tells them who',
    (managers, who) => {
      const writes = claimWrites(
        { ...inReview, entity: { ...openLedger, managers } },
        'approve',
        '',
        today,
      );
      expect(writes.record).toEqual([
        `${record('second_manager_approved')} · By Lido Nation`,
      ]);
      expect(writes.told[1]).toEqual({
        who,
        words: told('second_manager_approved', {
          entity: 'Open Ledger Tools',
          date: '5 December 2026',
          name: 'Amina Otieno',
          role: 'Operations lead',
        }),
      });
    },
  );

  test('declining is never public and quotes the reason as typed', () => {
    const reason = 'The claim code is not on the page you linked.';
    const writes = claimWrites(inReview, 'decline', reason, today);
    expect(writes.record).toEqual([]);
    expect(writes.recordNote).toBe(
      'Nothing. A declined claim is never public; the profile stays unclaimed.',
    );
    expect(plain(writes.told[0].words)).toBe(
      `${told('claim_declined', { date: '5 December 2026', reason })} You can start a new claim, or ask for another look.`,
    );
    expect(
      claimWrites(inReview, 'decline', '  ', today).told[0].words,
    ).toContain('“…”');
  });
});

describe('closing a dispute', () => {
  test.each([
    [true, 'dispute_closed_changed'],
    [false, 'dispute_closed_unchanged'],
  ])(
    'changed=%s adds nothing to the Record and tells the person in the words typed',
    (changed, key) => {
      const words = 'We revoked the link.';
      const writes = disputeWrites(dispute, changed, words, today);
      expect(writes.record).toEqual([]);
      expect(writes.recordNote).toMatch(/^Nothing\. A dispute is never public/);
      expect(plain(writes.told[0].words)).toBe(
        told(key, { entity: 'Kijani Labs', date: '5 December 2026', words }),
      );
    },
  );
});

describe('deciding changes', () => {
  test('two approvals and a refusal write two entries, By The entity, and one message', () => {
    const writes = changesWrites(
      changes.changes,
      {
        [name.id]: { decision: 'approve', reason: '' },
        [website.id]: { decision: 'refuse', reason: 'Wrong domain.' },
        [logo.id]: { decision: 'approve', reason: '' },
      },
      today,
    );
    expect(plain(writes.record.join('\n'))).toBe(
      [
        '5 December 2026 · Name changed from "Kijani Labs" to "Kijani Labs Ltd" · By The entity',
        `${record('logo_added')} · By The entity`,
      ].join('\n'),
    );
    expect(writes.recordNote).toMatch(/^A refused change is not public/);
    expect(plain(writes.told[0].words)).toBe(
      [
        told('detail_approved', { field: 'Name' }),
        told('detail_refused', { field: 'Website', reason: 'Wrong domain.' }),
        told('detail_approved', { field: 'Logo' }),
      ].join(' '),
    );
  });

  test('a website approval names both addresses; a changed logo says changed', () => {
    const writes = changesWrites(
      [website, { ...logo, oldValue: { light: '/old.png' } }],
      {
        [website.id]: { decision: 'approve', reason: '' },
        [logo.id]: { decision: 'approve', reason: '' },
      },
      today,
    );
    expect(writes.record).toEqual([
      '5 December 2026 · Website changed from https://kijanilabs.example to https://kijani.example · By The entity',
      `${record('logo_changed')} · By The entity`,
    ]);
  });

  test('only refusals add nothing; undecided changes are not mentioned', () => {
    expect(
      changesWrites(
        changes.changes,
        { [name.id]: { decision: 'refuse', reason: 'No' } },
        today,
      ),
    ).toMatchObject({
      record: [],
      recordNote: expect.stringMatching(/^Nothing\. A refused/),
    });
    expect(changesWrites(changes.changes, {}, today)).toEqual({
      record: [],
      recordNote: 'Nothing.',
      told: [],
    });
    expect(
      changesTotals([
        { decision: 'approve', reason: '' },
        { decision: 'refuse', reason: 'x' },
        undefined,
        { decision: 'approve', reason: '' },
      ]),
    ).toBe('2 to approve, 1 to refuse');
  });
});

test('claim states, entity status and dates read as on the boards', () => {
  expect(claimState(claim, reviewer)).toBe('Submitted');
  expect(claimState(inReview, reviewer)).toBe('In review · you');
  expect(claimState(inReview, 'stake1other')).toBe(
    'In review · started by stake1u8rvq…q4lnz',
  );
  expect(claimState(unconfirmed, reviewer)).toBe('Waiting for the email');
  expect(claimState({ ...inReview, state: 'approved' }, reviewer)).toBe(
    'Approved',
  );
  expect(entityStatus(claim.entity)).toBe('Company · not claimed');
  expect(entityStatus(openLedger)).toBe(
    'Open-source project · managed by 1 account',
  );
  expect(entityStatus({ ...openLedger, managers: 2, kind: 'unknown' })).toBe(
    'Entity · managed by 2 accounts',
  );
  expect(shortDate('2026-12-03T23:59:00Z')).toBe('3 Dec 2026');
  expect(longDate('2026-12-03T10:00:00Z')).toBe('3 December 2026');
  expect(shortDateTime('2026-12-03T11:42:00Z')).toBe('3 Dec 2026, 11:42 UTC');
  expect(shortDate('not a date')).toBe('—');
});

test('a logo’s line reads its type, pixels and size', () => {
  expect(
    logoLine({ type: 'image/png', bytes: 86_016, width: 512, height: 512 }),
  ).toBe('PNG, 512 × 512 px, 84 KB');
  expect(
    logoLine({ type: 'image/svg+xml', bytes: 200, width: 64, height: 32 }),
  ).toBe('SVG, 64 × 32 px, 1 KB');
  expect(
    logoLine({
      type: 'image/webp',
      bytes: 1_572_864,
      width: 2048,
      height: 1024,
    }),
  ).toBe('WEBP, 2048 × 1024 px, 1.5 MB');
});

describe('what a Plutus decision writes (spec 18 section 8)', () => {
  test('publishing adds the exact Record entry, By The entity, and tells the manager the API’s words', () => {
    const writes = plutusWrites(plutus, 'publish', '', today);
    const template = en.entityRecord.templates.plutus_link_published
      .replace(/<\/?value>/g, '')
      .replace('{address}', plutus.action.stakeAddress)
      .replace('{action}', plutus.action.title!);
    expect(writes.record.map(plain)).toEqual([
      plain(`5 December 2026 · ${template} · By The entity`),
    ]);
    expect(writes.told).toEqual([
      {
        who: 'The manager is told',
        words: told('link_published', { date: '5 December 2026' }),
      },
    ]);
  });

  test('an action with no title is named by its id', () => {
    const writes = plutusWrites(
      { ...plutus, action: { ...plutus.action, title: null } },
      'publish',
      '',
      today,
    );
    expect(writes.record[0]).toContain(`“${plutus.action.id}”`);
  });

  test('refusing adds nothing public and gives the manager the reason as written', () => {
    const writes = plutusWrites(
      plutus,
      'refuse',
      '  Two keys can spend. ',
      today,
    );
    expect(writes.record).toEqual([]);
    expect(writes.recordNote).toBe('Nothing. A refused link is never public.');
    expect(writes.told.map(({ words }) => plain(words))).toEqual([
      told('link_refused', { reason: 'Two keys can spend.' }),
    ]);
  });

  test('the script line: hash, version and size in bytes', () => {
    expect(scriptLine(plutus.script)).toBe(
      `${plutus.script.hash} · Plutus V3 · 2,184 bytes`,
    );
    expect(scriptLine({ ...plutus.script, size: null })).toBe(
      `${plutus.script.hash} · Plutus V3`,
    );
  });
});

test('Ties previews match the server message templates and the public Record, with no public refusal', () => {
  const item: ReviewActionTie = {
    id: plutus.id,
    kind: 'action',
    submittedAt: plutus.foundAt,
    entity: claim.entity,
    action: {
      ...plutus.action,
      kind: 'info',
      submittedAt: null,
      authors: [],
      tiedEntities: [],
    },
    statement: 'Our work',
    evidenceUrl: null,
    chain: { returnAddress: null, linkInForce: false },
  };
  const title = item.action.title?.trim() || item.action.id;
  const tie = tieWrites(item, 'tie', '', today);
  expect(tie.told[0].words).toBe(told('action_tied', { title }));
  expect(tie.record).toEqual([
    `${record('action_tied')
      .replace(/<\/?value>/g, '')
      .replace('{title}', title)} · By Lido Nation`,
  ]);
  const reason = 'Not their work. <script>literal text</script>';
  const refusal = tieWrites(item, 'refuse', reason, today);
  expect(refusal.record).toEqual([]);
  expect(refusal.told[0].words).toBe(told('tie_refused', { title, reason }));
  expect(refusal.recordNote).toBe('Nothing. A refusal is never public.');
  expect(
    tieWrites(
      { ...item, action: { ...item.action, title: ' ' } },
      'tie',
      '',
      today,
    ).told[0].words,
  ).toContain(item.action.id);
});

test('previews of requests about work match the server message templates and the public Record', () => {
  const [work, award, reason] = ['kijani/tool', 'Training', 'A fork'];
  const item: ReviewWorkRequest = {
    id: plutus.id,
    kind: 'suggest_work',
    submittedAt: plutus.foundAt,
    entity: claim.entity,
    work: {
      kind: 'github_repository',
      ref: work,
      title: work,
      listed: false,
      otherEntities: [],
    },
    award: { title: award, source: 'amaru', id: 'a1', link: null },
    evidenceUrl: 'https://example.test/report',
  };
  const line = (key: 'work_added' | 'work_linked' | 'work_unlinked') => [
    `${record(key)
      .replace(/<\/?value>/g, '')
      .replace('{work}', work)
      .replace('{award}', award)} · By Lido Nation`,
  ];
  const report: ReviewWorkRequest = { ...item, kind: 'report_link' };
  for (const [request, key, message] of [
    [item, 'work_linked', 'work_listed'],
    [{ ...item, award: null }, 'work_added', 'work_listed'],
    [report, 'work_unlinked', 'work_unlinked'],
  ] as const) {
    const writes = tieWrites(request, 'tie', '', today);
    expect(writes.record).toEqual(line(key));
    expect(writes.told[0].words).toBe(told(message, { work, award }));
  }
  const refusal = tieWrites(report, 'refuse', ` ${reason} `, today);
  expect(refusal.record).toEqual([]);
  expect(refusal.told[0].words).toBe(told('work_refused', { work, reason }));
});
