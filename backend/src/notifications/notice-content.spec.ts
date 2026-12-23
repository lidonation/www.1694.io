import { describe, expect, it } from 'vitest';
import { messageLocaleSchema } from '../entity-messages/entity-message.contract';
import { chatText } from './shared/chat-text';
import {
  commentOnNoteNotification,
  notePublicationNotification,
  reactionToCommentNotification,
  reactionToNoteNotification,
  replyToCommentNotification,
} from './interaction-notifications';
import en from './shared/messages/en';
import { renderNotice, type NoticeContent } from './shared/notice-content';
import { NotificationsService } from './notifications.service';
import { followedVoteNotice, renderNotices } from './voting-center-notices';
import type { VotingCenterNoticeEvent } from './voting-center-notice.contract';

const at = new Date('2026-12-21T21:44:51Z');
const actionId = `${'a'.repeat(64)}#0`;
const action = {
  id: actionId,
  title: `Fund *all* [the](https://evil.invalid) ${'x'.repeat(300)}`,
  type: 'treasury-withdrawal',
  expiry: 612,
};
const untitled = { ...action, title: '' };
const drep = { role: 'drep', credential: 'drep1' } as const;
const user = { role: 'delegator', credential: 'stake1' } as const;
const answer = (choice: 'Yes' | 'No') => ({ choice, responseId: 'r' });
const vote = {
  kind: 'DRepVoteSeen',
  at,
  txId: 't',
  slot: 1,
  drepName: 'Ada_*L*',
  vote: 'Yes',
} as const;
const moved = (joined: number, left: number, toEpoch = 610) =>
  ({
    kind: 'DelegationChanged',
    at,
    drep,
    afterSlot: 1,
    throughSlot: 2,
    fromEpoch: 609,
    toEpoch,
    joined: { count: joined, lovelace: '120000000000' },
    left: { count: left, lovelace: null },
  }) as const;
const events: VotingCenterNoticeEvent[] = [
  { kind: 'GovActionIndexed', at, action, recipients: [drep] },
  { kind: 'GovActionIndexed', at, action: untitled, recipients: [drep] },
  { kind: 'SurveySettled', at, action, recipients: [user] },
  ...[640, null].map((endEpoch) => ({
    kind: 'PollPublished' as const,
    at,
    poll: { txHash: 'b'.repeat(64), index: 0, title: '', endEpoch },
    recipients: [user],
  })),
  ...[drep, user].flatMap((recipient) => [
    {
      kind: 'EpochStarted' as const,
      at,
      epoch: 612,
      actions: [{ action, participants: [{ recipient, completed: false }] }],
    },
    {
      kind: 'ActionFinalDay' as const,
      at,
      action,
      closesAt: at,
      participants: [{ recipient, completed: false }],
    },
  ]),
  {
    ...vote,
    action,
    delegators: [
      { recipient: user },
      { recipient: user, answer: answer('Yes') },
      { recipient: user, answer: answer('No') },
    ],
  },
  {
    kind: 'DRepReplyPosted',
    at,
    action,
    replyId: '1',
    drepId: 'drep1',
    drepName: 'Ada',
    text: '![alt](https://evil.invalid)',
    delegators: [{ recipient: user, answer: answer('Yes') }],
  },
  ...['190000', undefined].map((feeLovelace) => ({
    kind: 'SponsoredTxConfirmed' as const,
    at,
    wallet: user,
    count: 10,
    feeLovelace,
  })),
  {
    kind: 'NoteHidden',
    at,
    action,
    noteId: '1',
    decisionId: '1',
    author: user,
  },
  ...(['keep', 'hide'] as const).map((decision) => ({
    kind: 'ReportDecided' as const,
    at,
    action,
    reportId: '1',
    reporter: user,
    decision,
  })),
  moved(1, 0),
  moved(3, 0),
  moved(0, 1),
  moved(0, 3),
  moved(1, 2, 609),
];
const proposalVote = (choice: string, title?: string) =>
  NotificationsService.prototype.newVoteOnProposalNotification(
    1e12,
    'drep1',
    choice,
    title,
  );
const followed = { drepId: 'drep1abc', vote: 'Abstain', actionId };
const contents: NoticeContent[] = [
  ...events.flatMap((event) =>
    renderNotices(event).map((notice) => notice.content),
  ),
  followedVoteNotice(followed).content,
  followedVoteNotice({ ...followed, drepName: '*A*', actionTitle: 'T_' })
    .content,
  commentOnNoteNotification(1e12, 'drep1', 'stake1').content,
  replyToCommentNotification('stake1').content,
  reactionToNoteNotification('rocket', 'stake1', 'drep1', 1e12).content,
  reactionToCommentNotification('like', 'stake1').content,
  notePublicationNotification(1e12, 'drep1').content,
  proposalVote('yes', 'A *title*').content,
  proposalVote('No').content,
];

describe('notice wording', () => {
  it('covers every kind in the catalog', () => {
    expect(new Set<string>(contents.map((content) => content.kind))).toEqual(
      new Set(
        Object.entries(en.notices)
          .filter(([, text]) => typeof text === 'object')
          .map(([kind]) => kind),
      ),
    );
  });

  it.each(messageLocaleSchema.options)(
    'renders every notice in %s with its links and nothing unescaped',
    (locale) => {
      for (const content of contents) {
        const { title, message } = renderNotice(content, locale);
        const label = `${content.kind}: ${title} / ${message}`;
        expect(`${title}${message}`, label).not.toMatch(
          /[{}]|<\/?\w+>|undefined|null/,
        );
        expect(message, label).not.toContain('](https://evil');
        for (const href of Object.values(content.links ?? {}))
          expect(message, label).toContain(`](${href})`);
        for (const channel of ['telegram', 'discord', 'signal'] as const)
          expect(
            chatText({ title, message }, channel, 'https://1694.io').length,
            label,
          ).toBeLessThan(2000);
        if (locale !== 'en') {
          const english = renderNotice(content);
          expect(title, label).not.toBe(english.title);
          expect(message, label).not.toBe(english.message);
        }
      }
    },
  );

  it('translates our words and leaves names and titles as written', () => {
    const { content } = followedVoteNotice({
      ...followed,
      vote: 'No',
      drepName: 'Yes',
      actionTitle: 'Hard fork',
    });
    expect(renderNotice(content, 'de').message).toBe(
      `Yes hat mit Nein über „Hard fork“ abgestimmt.\n\n[Aktion öffnen](/cardano-governance-actions/${encodeURIComponent(actionId)})`,
    );
  });

  it('names an untitled action by its type in the reader’s language', () => {
    const [{ content }] = renderNotices({
      ...vote,
      action: untitled,
      delegators: [{ recipient: user }],
    });
    expect(renderNotice(content).message).toContain('“Treasury withdrawal”');
    expect(renderNotice(content, 'de').message).toContain(
      '„Auszahlung aus der Treasury“',
    );
    const unknown = { ...content, values: { ...content.values, type: '' } };
    expect(renderNotice(unknown, 'de').message).toContain(
      '„Eine Governance\\-Aktion“',
    );
  });
});
