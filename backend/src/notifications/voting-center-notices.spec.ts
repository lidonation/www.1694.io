import { chatText } from './shared/chat-text';
import { describe, expect, it } from 'vitest';
import type {
  EpochReport,
  VotingCenterNoticeEvent,
} from './voting-center-notice.contract';
import { idParam } from './voting-center-notices.controller';
import {
  compactAda,
  followedVoteNotice,
  renderNotices,
  signedAda,
} from './voting-center-notices';

const at = new Date('2026-12-07T12:31:00Z');
const action = {
  id: `${'a'.repeat(64)}#0`,
  title: 'A new action',
  type: 'Info Action',
  expiry: 612,
};
const drep = { role: 'drep', credential: 'drep1' } as const;
const user = { role: 'delegator', credential: 'stake1' } as const;
const other = { role: 'delegator', credential: 'stake2' } as const;
const answer = { choice: 'Yes', responseId: 'response1' } as const;

const rows = (event: VotingCenterNoticeEvent) => renderNotices(event);

describe('Voting Center notice events', () => {
  it('notifies DReps on indexing and delegators on survey settlement', () => {
    const recipients = [user, drep];
    expect(rows({ kind: 'GovActionIndexed', action, recipients, at })).toEqual([
      expect.objectContaining({
        recipient: 'voting-center:drep:drep1',
        dedupeKey: `new-action:drep:${action.id}`,
      }),
    ]);
    expect(rows({ kind: 'SurveySettled', action, recipients, at })).toEqual([
      expect.objectContaining({
        recipient: 'voting-center:delegator:stake1',
        dedupeKey: `new-action:delegator:${action.id}`,
      }),
    ]);
  });

  it('only sends the deadline notice in the last epoch to unfinished participants', () => {
    const actions = [
      {
        action,
        participants: [
          { recipient: drep, completed: true },
          { recipient: user, completed: false },
        ],
      },
    ];
    expect(rows({ kind: 'EpochStarted', epoch: 611, actions, at })).toEqual([]);
    expect(rows({ kind: 'EpochStarted', epoch: 612, actions, at })).toEqual([
      expect.objectContaining({
        recipient: 'voting-center:delegator:stake1',
        epoch: 612,
        dedupeKey: `deadline:delegator:${action.id}`,
      }),
    ]);
  });

  it('reminds unfinished participants once more when under a day is left', () => {
    const notices = rows({
      kind: 'ActionFinalDay',
      action,
      closesAt: new Date('2026-12-21T21:44:51Z'),
      participants: [
        { recipient: drep, completed: false },
        { recipient: user, completed: false },
        { recipient: other, completed: true },
      ],
      at,
    });
    expect(notices).toEqual([
      expect.objectContaining({
        recipient: 'voting-center:drep:drep1',
        dedupeKey: `deadline-day:drep:${action.id}`,
        title: 'Closes in under a day',
      }),
      expect.objectContaining({
        recipient: 'voting-center:delegator:stake1',
        dedupeKey: `deadline-day:delegator:${action.id}`,
      }),
    ]);
    expect(notices[0].message).toContain(
      'closes on 2026-12-21 at 21:44 UTC. You have not voted.',
    );
    expect(notices[1].message).toContain('You have not answered it.');
  });

  it('invites each role a poll asks, linking to the poll', () => {
    const poll = {
      txHash: 'b'.repeat(64),
      index: 0,
      title: 'Treasury *priorities*',
      endEpoch: 640,
    };
    const spo = { role: 'spo', credential: 'pool1' } as const;
    const notices = rows({
      kind: 'PollPublished',
      poll,
      recipients: [drep, user, spo],
      at,
    });
    expect(notices.map((n) => n.dedupeKey)).toEqual([
      `new-poll:drep:${poll.txHash}#0`,
      `new-poll:delegator:${poll.txHash}#0`,
      `new-poll:spo:${poll.txHash}#0`,
    ]);
    expect(notices[0]).toMatchObject({
      recipient: 'voting-center:drep:drep1',
      title: 'New poll to answer',
    });
    expect(notices[0].message).toBe(
      `“Treasury \\*priorities\\*” is open until the end of epoch 640.\n\n[Answer it](/cardano-governance-surveys/${poll.txHash}/0)`,
    );
    expect(
      rows({
        kind: 'PollPublished',
        poll: { ...poll, endEpoch: null },
        recipients: [drep],
        at,
      })[0].message,
    ).toMatch(/^“Treasury \\\*priorities\\\*” is open\./);
  });

  it('chooses voted or voted-against exclusively with one common event key', () => {
    const event = {
      kind: 'DRepVoteSeen',
      action,
      at,
      txId: 'vote1',
      slot: 1,
      drepName: 'Ada',
      vote: 'No',
      rationale: 'https://untrusted.invalid',
      delegators: [{ recipient: user, answer }, { recipient: other }],
    } as const;
    const notices = rows({ ...event, delegators: [...event.delegators] });
    expect(notices).toHaveLength(2);
    expect(notices[0]).toMatchObject({
      title: 'Ada voted against your answer',
      sourceResponseId: 'response1',
    });
    expect(notices[0].message).toContain(
      '[See your record](/voting-center/record)',
    );
    expect(notices[1].title).toBe('Ada voted');
    expect(notices.map((row) => row.dedupeKey)).toEqual(
      Array(2).fill(`drep-vote:vote1:${action.id}`),
    );
    expect(
      rows({
        ...event,
        vote: 'Yes',
        delegators: [{ recipient: user, answer }],
      })[0].message,
    ).toContain('as you answered');
  });

  it('bounds an untrusted DRep name in the title', () => {
    const [vote] = rows({
      kind: 'DRepVoteSeen',
      action,
      at,
      txId: 'vote1',
      slot: 1,
      drepName: 'A'.repeat(5000),
      vote: 'No',
      delegators: [{ recipient: user }],
    });
    expect(vote.title).toBe(`${'A'.repeat(80)}… voted`);
  });

  it('only links a CID through the configured HTTPS gateway', () => {
    const cid = `Qm${'a'.repeat(44)}`;
    const event = {
      kind: 'DRepVoteSeen',
      action,
      at,
      txId: 'vote1',
      slot: 1,
      drepName: 'Ada',
      vote: 'No',
      rationale: `ipfs://${cid}`,
      delegators: [{ recipient: user, answer }],
    } satisfies VotingCenterNoticeEvent;
    expect(
      renderNotices(event, 'https://ipfs.example.test/ipfs')[0].message,
    ).toContain(
      `[Read their rationale](https://ipfs.example.test/ipfs/${cid})`,
    );
    expect(
      renderNotices(event, 'https://ipfs.example.test')[0].message,
    ).toContain(
      `[Read their rationale](https://ipfs.example.test/ipfs/${cid})`,
    );
    expect(
      renderNotices(event, 'http://ipfs.example.test/ipfs')[0].message,
    ).toContain('[See your record]');
  });

  it('escapes untrusted Markdown and limits private reply previews to answering delegators', () => {
    const [reply] = rows({
      kind: 'DRepReplyPosted',
      at,
      action: { ...action, title: '[fake](https://evil.invalid)\n# title' },
      drepId: 'drep1',
      drepName: '**Ada**',
      replyId: 'reply1',
      text: `![alt](https://evil.invalid) ${'界'.repeat(130)}`,
      delegators: [{ recipient: user, answer }],
    });
    expect(reply).toMatchObject({
      dedupeKey: 'reply:reply1',
      visibleToDelegatorsOf: 'drep1',
      sourceResponseId: 'response1',
      title: '**Ada** replied',
    });
    expect(reply.message).toContain('\\[fake\\]\\(https\\:');
    expect(reply.message).toContain('\\!\\[alt\\]');
    expect(reply.message).not.toContain('界'.repeat(120));
    // Replies are shown on the delegator's record, nowhere else.
    expect(reply.message).toContain(
      '…”\n\n[Read the reply](/voting-center/record)',
    );
  });

  it('only notices the tenth sponsorship and adds no link', () => {
    expect(
      rows({ kind: 'SponsoredTxConfirmed', at, wallet: user, count: 9 }),
    ).toEqual([]);
    expect(
      rows({ kind: 'SponsoredTxConfirmed', at, wallet: user, count: 11 }),
    ).toEqual([]);
    const [row] = rows({
      kind: 'SponsoredTxConfirmed',
      at,
      wallet: user,
      count: 10,
      feeLovelace: '190000',
    });
    expect(row.dedupeKey).toBe('sponsored-used-up');
    expect(row.message).toContain('₳ 0.19');
    expect(row.message).not.toContain('[');
  });

  it('keys moderation decisions separately and does not repeat private note text', () => {
    expect(
      rows({
        kind: 'NoteHidden',
        at,
        action,
        author: user,
        noteId: 'note',
        decisionId: 'decision',
      })[0].dedupeKey,
    ).toBe('note-hidden:note:decision');
    expect(
      rows({
        kind: 'ReportDecided',
        at,
        action,
        reporter: drep,
        reportId: 'report',
        decision: 'hide',
      })[0].dedupeKey,
    ).toBe('report-decided:report');
  });
});

describe('chat text', () => {
  const notice = {
    title: 'New action to vote on',
    message:
      '“Fund \\*all\\* the things”, a Info Action, closes at the end of epoch 612.\n\n[Open it](/voting-center/actions/abc%230)',
  };
  const origin = 'https://preview.1694.io';

  it('gives Telegram plain text with an absolute link', () => {
    expect(chatText(notice, 'telegram', origin)).toBe(
      'New action to vote on\n\n“Fund *all* the things”, a Info Action, closes at the end of epoch 612.\n\nOpen it: https://preview.1694.io/voting-center/actions/abc%230',
    );
  });

  it('keeps Discord Markdown escaped and makes the link absolute', () => {
    expect(chatText(notice, 'discord', origin)).toBe(
      '**New action to vote on**\n“Fund \\*all\\* the things”, a Info Action, closes at the end of epoch 612.\n\n[Open it](<https://preview.1694.io/voting-center/actions/abc%230>)',
    );
  });

  it('keeps an absolute HTTPS link and drops links without a site origin', () => {
    const rationale = {
      title: 'Ada voted',
      message:
        'They voted No.\n\n[Read their rationale](https://ipfs.io/ipfs/cid)',
    };
    expect(chatText(rationale, 'telegram', origin)).toContain(
      'Read their rationale: https://ipfs.io/ipfs/cid',
    );
    expect(chatText(notice, 'telegram', undefined)).toBe(
      'New action to vote on\n\n“Fund *all* the things”, a Info Action, closes at the end of epoch 612.',
    );
  });
});

it('refuses notice IDs beyond the integer column before querying', () => {
  expect(() => idParam.transform('2147483648', { type: 'param' })).toThrow();
  expect(idParam.transform('2147483647', { type: 'param' })).toBe('2147483647');
});

describe('DRep delegation notices', () => {
  const changed = (
    joined: { count: number; lovelace: string | null },
    left: { count: number; lovelace: string | null },
  ): VotingCenterNoticeEvent => ({
    kind: 'DelegationChanged',
    drep,
    afterSlot: 10,
    throughSlot: 20,
    fromEpoch: 609,
    toEpoch: 610,
    joined,
    left,
    at,
  });

  it('batches one notice for the DRep, keyed by the slots it covers, linking the Timeline filtered to Delegations', () => {
    const [notice, ...rest] = rows(
      changed(
        { count: 3, lovelace: '120000000000' },
        { count: 1, lovelace: '4000000000' },
      ),
    );
    expect(rest).toEqual([]);
    expect(notice).toMatchObject({
      recipient: 'voting-center:drep:drep1',
      dedupeKey: 'drep-delegation:10:20',
      title: 'Delegators joined and left you',
    });
    expect(notice.message).toBe(
      '3 delegators joined with ₳120k, 1 delegator left with ₳4k in epochs 609–610.\n\n[See your Timeline](/dreps/drep1/timeline?category=d&cursor=610)',
    );
  });

  it('says an unknown amount is unknown and sends nothing for an empty batch', () => {
    expect(
      rows(changed({ count: 0, lovelace: '0' }, { count: 1, lovelace: null })),
    ).toEqual([
      expect.objectContaining({
        title: 'A delegator left you',
        message: expect.stringContaining(
          '1 delegator left with an unknown amount',
        ),
      }),
    ]);
    expect(
      rows(changed({ count: 0, lovelace: '0' }, { count: 0, lovelace: '0' })),
    ).toEqual([]);
  });
});

describe('epoch report', () => {
  const report: EpochReport = {
    epoch: 610,
    currentEpoch: 611,
    power: { lovelace: '1500000000000', previous: '1480000000000' },
    delegators: {
      joined: 5,
      left: 2,
      largestJoined: '120000000000',
      largestLeft: null,
    },
    rank: { now: 12, before: 15 },
    activity: { voted: 2, eligible: 8, covered: 5 },
    open: [
      { action: { ...action, expiry: 611 }, voted: false },
      { action: { ...action, title: 'Voted' }, voted: true },
      { action: { ...action, title: 'Later', expiry: 613 }, voted: false },
    ],
  };
  const told = (change: Partial<EpochReport> = {}) => {
    const [notice, ...rest] = rows({
      kind: 'EpochReported',
      at,
      epoch: 610,
      drep,
      report: { ...report, ...change },
    });
    expect(rest).toEqual([]);
    return notice;
  };
  const href = `/voting-center/actions/${encodeURIComponent(action.id)}`;

  it('tells one DRep about one epoch, listing the actions still waiting', () => {
    const notice = told();
    expect(notice).toMatchObject({
      recipient: 'voting-center:drep:drep1',
      dedupeKey: 'epoch-report:610',
      epoch: 610,
      title: 'Your report for epoch 610',
    });
    expect(notice.message).toBe(
      [
        'Your voting power after epoch 610 is ₳1.5M (+₳20k on epoch 609).',
        '',
        '- Delegators: +3 (5 joined, 2 left)',
        '- Largest delegation gained: ₳120k',
        '- Rank by voting power: 12 (up from 15)',
        '- Votes: cast on 2 actions in epoch 610. You have voted on 5 of the 8 actions open then (63%)',
        '- Open now: 3 actions, 2 waiting for your vote',
        `- Closes at the end of this epoch: [A new action](${href})`,
        `- 2 epochs left: [Later](${href})`,
        '',
        '[See your DRep page](/dreps/drep1)',
      ].join('\n'),
    );
  });

  it.each<[string, Partial<EpochReport>, string]>([
    [
      'a loss',
      { power: { lovelace: '4000000', previous: '1504000000' } },
      'is ₳4 (−₳1.5k on epoch 609).',
    ],
    [
      'no change',
      { power: { lovelace: '4000000', previous: '4000000' } },
      'is ₳4 (same as epoch 609).',
    ],
    [
      'a DRep with no epoch before',
      { power: { lovelace: '4000000', previous: null } },
      'after epoch 610 is ₳4.\n',
    ],
    [
      'no voting power on record',
      { power: null },
      'There is no voting power on record for you after epoch 610.',
    ],
    [
      'more leaving than joining',
      {
        delegators: {
          joined: 1,
          left: 3,
          largestJoined: null,
          largestLeft: '900000000000',
        },
      },
      '- Delegators: −2 (1 joined, 3 left)\n- Largest delegation lost: ₳900k',
    ],
    ['a lost place', { rank: { now: 12, before: 9 } }, '12 (down from 9)'],
    ['a first rank', { rank: { now: 12, before: null } }, 'power: 12\n'],
    [
      'an epoch without open actions',
      { activity: { voted: 0, eligible: 0, covered: 0 } },
      '- Votes: no action was open in epoch 610',
    ],
    ['no open action now', { open: [] }, '- Open now: no actions\n'],
    [
      'every action voted on',
      { open: [{ action, voted: true }] },
      `- Open now: 1 action, and you have voted on it\n- Next to close, with 1 epoch left: [A new action](${href})`,
    ],
  ])('words %s', (_, change, text) => {
    expect(told(change).message).toContain(text);
  });

  it('leaves out figures it could not read rather than showing zero', () => {
    const { message } = told({ delegators: null, rank: null });
    expect(message).not.toMatch(/Delegators|delegation|Rank/);
  });

  it('says a quiet epoch in one sentence, but never while an action waits', () => {
    const quiet = {
      delegators: {
        joined: 0,
        left: 0,
        largestJoined: null,
        largestLeft: null,
      },
      activity: { voted: 0, eligible: 1, covered: 1 },
      open: [{ action, voted: true }],
    };
    expect(told(quiet)).toMatchObject({
      title: 'Epoch 610 was quiet',
      message:
        'Nobody joined or left you, and no action is waiting for your vote. Your voting power after epoch 610 is ₳1.5M (+₳20k on epoch 609).\n\n[See your DRep page](/dreps/drep1)',
    });
    expect(
      told({ ...quiet, open: [{ action, voted: false }] }).message,
    ).toContain('- Delegators: no change');
  });
});

describe('signedAda', () => {
  it.each([
    [1_500_000_000_000n, '+₳1.5M'],
    [-950_000_000n, '−₳950'],
    [-1n, '−₳<1'],
    [0n, '0'],
  ])('writes %s as %s', (difference, text) => {
    expect(signedAda(difference)).toBe(text);
  });
});

describe('compactAda', () => {
  it.each([
    ['0', '₳0'],
    ['500000', '₳<1'],
    ['950000000', '₳950'],
    ['1250000000', '₳1.2k'],
    ['120000000000', '₳120k'],
    ['1599999000000', '₳1.5M'],
    ['250000000000000', '₳250M'],
    ['3000000000000000', '₳3B'],
  ])('%s lovelace reads %s', (lovelace, text) => {
    expect(compactAda(lovelace)).toBe(text);
  });
});

describe('followed DRep vote notices', () => {
  const drepId = `drep1${'q'.repeat(52)}`;
  const actionId = `${'0b'.repeat(32)}#0`;
  const href = `/cardano-governance-actions/${'0b'.repeat(32)}%230`;

  it('names the DRep, the vote and the action, with a link to the action', () => {
    const notice = followedVoteNotice({
      drepId,
      drepName: '  Ada\n Lovelace ',
      vote: 'No',
      actionId,
      actionTitle: 'Treasury withdrawal',
    });
    expect(notice).toMatchObject({
      title: 'A DRep you follow voted',
      message: `Ada Lovelace voted No on “Treasury withdrawal”.\n\n[Open the action](${href})`,
    });
    expect(chatText(notice, 'telegram', 'https://1694.io')).toBe(
      `A DRep you follow voted\n\nAda Lovelace voted No on “Treasury withdrawal”.\n\nOpen the action: https://1694.io${href}`,
    );
    expect(chatText(notice, 'discord', 'https://preview.1694.io')).toBe(
      `**A DRep you follow voted**\nAda Lovelace voted No on “Treasury withdrawal”.\n\n[Open the action](<https://preview.1694.io${href}>)`,
    );
  });

  it('falls back to IDs only for the part that could not be read', () => {
    expect(
      followedVoteNotice({ drepId, drepName: null, vote: 'Yes', actionId })
        .message,
    ).toBe(
      `${drepId} voted Yes on ${'0b'.repeat(32)}\\#0.\n\n[Open the action](${href})`,
    );
    expect(
      followedVoteNotice({
        drepId,
        drepName: ' ',
        vote: 'Abstain',
        actionId,
        actionTitle: 'Budget',
      }).message,
    ).toMatch(new RegExp(`^${drepId} voted Abstain on “Budget”`));
  });

  it('escapes and bounds untrusted names and titles', () => {
    const { message } = followedVoteNotice({
      drepId,
      drepName: `[x](https://evil.example)${'n'.repeat(200)}`,
      vote: 'Yes',
      actionId,
      actionTitle: 't'.repeat(500),
    });
    expect(message).not.toContain('](https://evil');
    expect(message).toContain(`${'n'.repeat(55)}…`);
    expect(message).toContain(`${'t'.repeat(200)}…”`);
    expect(message.length).toBeLessThan(2000);
  });
});
