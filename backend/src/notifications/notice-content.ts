import { IntlMessageFormat } from 'intl-messageformat';
import type { MessageLocale } from '../entity-messages/entity-message.contract';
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
  key: 'chatTest' | 'signalLinked',
  locale: MessageLocale,
) => format(locale, `notices.${key}`);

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
  plain(value).replace(/[!-/:-@\[-`{-~]/g, '\\$&');

// Written by people, so escaped in Markdown. Every other value is a code or a number.
const FREE_TEXT = ['title', 'drep', 'text', 'action'];

/** The title is plain text; the message is Markdown with every untrusted value escaped. */
export function renderNotice(
  { kind, values, links = {} }: NoticeContent,
  locale: MessageLocale = 'en',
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
  const { open, ...inline } = links;
  const tags = Object.fromEntries(
    Object.entries(inline).map(([name, href]) => [
      name,
      (label: string[]) => `[${label.join('')}](${href})`,
    ]),
  );
  const body = format(locale, `notices.${kind}.body`, { ...escaped, ...tags });
  return {
    title: format(locale, `notices.${kind}.title`, named),
    message: open
      ? `${body}\n\n[${format(locale, `notices.${kind}.open`, named)}](${open})`
      : body,
  };
}
