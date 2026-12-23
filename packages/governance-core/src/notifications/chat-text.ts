import type { ChatChannel } from './chat-channels';
import { markdownText } from './notice-content';

const link = /\[([^\]]*)\]\(([^)\s]+)\)/g;
const unescape = (value: string) => value.replace(/\\([!-/:-@[-`{-~])/g, '$1');

/**
 * A notice as a chat message: plain text for Telegram, Markdown for Discord. Site links
 * become absolute on `origin`; without one they are left out.
 */
export function chatText(
  notice: { title: string; message: string },
  channel: ChatChannel,
  origin?: string,
) {
  const absolute = (href: string) =>
    href.startsWith('https://')
      ? href
      : origin && href.startsWith('/')
        ? `${origin}${href}`
        : null;
  const body = notice.message
    .replace(link, (_, label: string, href: string) => {
      const url = absolute(href);
      if (!url) return '';
      return channel === 'discord'
        ? `[${label}](<${url}>)`
        : `${label}: ${url}`;
    })
    .trim();
  return channel === 'discord'
    ? `**${markdownText(notice.title)}**\n${body}`
    : `${notice.title}\n\n${unescape(body)}`;
}
