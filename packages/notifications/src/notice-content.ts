import { IntlMessageFormat } from 'intl-messageformat';
import type { MessageLocale } from './message-locale';
import de from './messages/de';
import en from './messages/en';
import ja from './messages/ja';
import sw from './messages/sw';
import vi from './messages/vi';
import zh from './messages/zh';

// Generated from the frontend catalogs by scripts/sync-shared-packages.mjs, so the inbox
// and the chats read the same translations.
type Notices = (typeof en)['notices'];
type FixedText = {
  [K in keyof Notices]: Notices[K] extends string ? K : never;
}[keyof Notices];
/** Wording that is not a notice; the untitled fallbacks are only used inside one. */
export type FixedNoticeText = Exclude<
  FixedText,
  'untitledAction' | 'untitledPoll'
>;
export type NoticeKind = Exclude<keyof Notices, FixedText>;

/**
 * What a notice says, without its wording. `links.open` follows the message; any other
 * link is the target of the tag of that name inside it. The inbox renders this in the
 * language being browsed (frontend `noticeContent.ts`), a chat in the recipient's.
 */
export type NoticeContent = {
  kind: NoticeKind;
  values: Record<string, string | number>;
  links?: Record<string, string>;
  /** Facts listed under the message, worded by `<kind>.<text>`; `values` apply here too. */
  lines?: NoticeLine[];
  /**
   * A list a short message may cut. What it leaves out, and the `hidden` ones never
   * stored, are counted in `<kind>.more`, whose `all` tag links to `all`.
   */
  items?: { list: NoticeLine[]; hidden: number; all: string };
};
export type NoticeLine = {
  text: string;
  values: Record<string, string | number>;
  links?: Record<string, string>;
};

const CATALOGS: Record<MessageLocale, object> = { en, de, ja, sw, vi, zh };
const formats = new Map<string, IntlMessageFormat>();

function format(
  locale: MessageLocale,
  path: string,
  values: Record<string, unknown> = {},
) {
  const key = `${locale}:${path}`;
  let message = formats.get(key);
  if (!message) {
    const text = path
      .split('.')
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown>)?.[part],
        CATALOGS[locale],
      );
    if (typeof text !== 'string')
      throw new Error(`Missing notice message ${key}`);
    message = new IntlMessageFormat(text, locale);
    formats.set(key, message);
  }
  const result = message.format<string>(values as Record<string, never>);
  return Array.isArray(result) ? result.join('') : String(result);
}

export const fixedNoticeText = (
  key: FixedNoticeText,
  locale: MessageLocale,
  values?: Record<string, string | number>,
) => format(locale, `notices.${key}`, values);

/**
 * One line of text that PostgreSQL can store. On-chain metadata may hold a NUL or half a
 * surrogate pair, which `jsonb` refuses; one such name would block every notice in its batch.
 */
export const plain = (value: string) =>
  value
    .replace(/\s+/gu, ' ')
    .replace(/[\p{Cc}\p{Cs}]/gu, '')
    .trim();
export const markdownText = (value: string) =>
  plain(value).replace(/[!-/:-@[-`{-~]/g, '\\$&');

// Written by people, so escaped in Markdown. Every other value is a code or a number.
const FREE_TEXT = ['title', 'drep', 'text', 'action'];

function wording(
  kind: NoticeKind,
  values: Record<string, string | number>,
  links: Record<string, string>,
  locale: MessageLocale,
) {
  const named: Record<string, string | number> = { ...values };
  // A vote notice without a title names the action by its ID instead.
  if (named.title === '' && kind === 'newPoll')
    named.title = format(locale, 'notices.untitledPoll');
  else if (named.title === '' && 'type' in named)
    named.title = format(locale, 'notices.untitledAction', named);
  for (const key of ['vote', 'answer'])
    if (Object.hasOwn(en.vote, named[key] ?? ''))
      named[key] = format(locale, `vote.${named[key]}`);
  const escaped = Object.fromEntries(
    Object.entries(named).map(([key, value]) => [
      key,
      FREE_TEXT.includes(key) ? markdownText(String(value)) : value,
    ]),
  );
  const tags = Object.fromEntries(
    Object.entries(links).map(([name, href]) => [
      name,
      (label: string[]) => `[${label.join('')}](${href})`,
    ]),
  );
  return {
    plain: (part: string) => format(locale, `notices.${kind}.${part}`, named),
    markdown: (part: string) =>
      format(locale, `notices.${kind}.${part}`, { ...escaped, ...tags }),
  };
}

/**
 * The title is plain text; the message is Markdown with every untrusted value escaped.
 * At most `maxItems` of the notice's items are written out.
 */
export function renderNotice(
  { kind, values, links = {}, lines = [], items }: NoticeContent,
  locale: MessageLocale = 'en',
  maxItems = Infinity,
) {
  const { open, ...inline } = links;
  const notice = wording(kind, values, inline, locale);
  const line = ({ text, values: own, links = {} }: NoticeLine) =>
    `- ${wording(kind, { ...values, ...own }, links, locale).markdown(text)}`;
  const shown = items?.list.slice(0, maxItems) ?? [];
  const count = items ? items.list.length - shown.length + items.hidden : 0;
  const list = [
    ...[...lines, ...shown].map(line),
    ...(count
      ? [line({ text: 'more', values: { count }, links: { all: items.all } })]
      : []),
  ];
  return {
    title: notice.plain('title'),
    message: [
      notice.markdown('body'),
      ...(list.length ? [list.join('\n')] : []),
      ...(open ? [`[${notice.plain('open')}](${open})`] : []),
    ].join('\n\n'),
  };
}
