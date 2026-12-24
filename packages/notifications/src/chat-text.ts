import type { ChatChannel } from './chat-channels';
import type { MessageLocale } from './message-locale';
import { pushPayload } from './push-payload';
import {
  markdownText,
  renderNotice,
  type NoticeContent,
} from './notice-content';

// An escaped character is matched first, so a bracket in a name or title is never a link's.
const markdownLink = /\\.|\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)/g;
const unescapeMarkdown = (value: string) =>
  value.replace(/\\([!-/:-@[-`{-~])/g, '$1');

/**
 * A notice as a chat message: plain text for Telegram, Markdown for Discord. Site links
 * become absolute on `origin`; without one they are left out. A push is its JSON payload.
 */
export function chatText(
  notice: { title: string; message: string },
  channel: ChatChannel,
  origin?: string,
) {
  if (channel === 'push') return pushText(notice);
  const absolute = (href: string) =>
    href.startsWith('https://')
      ? href
      : origin && href.startsWith('/')
        ? `${origin}${href}`
        : null;
  const body = notice.message
    .replace(markdownLink, (text, label: string, href?: string) => {
      if (href === undefined) return text;
      const url = absolute(href);
      if (!url) return '';
      return channel === 'discord'
        ? `[${label}](<${url}>)`
        : `${label}: ${url}`;
    })
    .trim();
  return channel === 'discord'
    ? `**${markdownText(notice.title)}**\n${body}`
    : `${notice.title}\n\n${unescapeMarkdown(body)}`;
}

/** The short form: the text without its links or closing link line, and one page to open. */
function pushText({ title, message }: { title: string; message: string }) {
  const pages: string[] = [];
  const body = message
    .replace(markdownLink, (text, label: string, href?: string) => {
      if (href === undefined) return text;
      if (href.startsWith('/')) pages.push(href);
      return label;
    })
    .split('\n\n');
  // A notice's closing link is its last paragraph; the notification itself is that link.
  if (/(?:^|\n\n)\[(?:\\.|[^\]\\])*\]\([^)\s]+\)$/.test(message)) body.pop();
  return pushPayload({
    title,
    body: unescapeMarkdown(body.join('\n')),
    url: pages.at(-1),
  });
}

/** Under Discord's 2,000 characters, the shortest limit of the chat channels. */
export const CHAT_TEXT_LIMIT = 1900;
/** A chat lists this many items at most; the inbox lists every stored one. */
export const CHAT_ITEMS = 5;

/** A notice as a chat message, with as many of its items as fit. */
export function chatNotice(
  content: NoticeContent,
  locale: MessageLocale,
  channel: ChatChannel,
  origin?: string,
) {
  for (let items = CHAT_ITEMS; ; items--) {
    const text = chatText(
      renderNotice(content, locale, items),
      channel,
      origin,
    );
    if (!content.items || items === 0 || text.length <= CHAT_TEXT_LIMIT)
      return text;
  }
}
