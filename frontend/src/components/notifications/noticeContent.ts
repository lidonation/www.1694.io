import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { Notification } from '../../../types/commonTypes';

const siteOrHttps = /^(?:\/(?!\/)|https:\/\/)/;

/**
 * Words a notice stored as kind and values in the language being browsed. Null for one
 * stored as text only, or of a kind this build does not know: its stored text is shown.
 * Backend `renderNotice` words the same messages for chats, so keep the two in step.
 */
export function useNoticeText(
  link: (href: string, label: ReactNode, key: string) => ReactNode,
) {
  const t = useTranslations('notificationMenu.notices');
  const voteName = useTranslations('notificationMenu.vote');
  return ({ content }: Notification) => {
    if (!content) return null;
    const { kind, values, links = {} } = content;
    const say = (part: string) => `${kind}.${part}` as 'newAction.title';
    if (!t.has(say('title')) || !t.has(say('body'))) return null;
    const named: Record<string, string | number> = { ...values };
    if (named.title === '' && kind === 'newPoll')
      named.title = t('untitledPoll');
    else if (named.title === '' && 'type' in named)
      named.title = t('untitledAction', named as { type: string });
    for (const key of ['vote', 'answer']) {
      const vote = named[key] as 'Yes';
      if (vote && voteName.has(vote)) named[key] = voteName(vote);
    }
    const { open, ...inline } = links;
    const target = (href: string, label: ReactNode, key: string) =>
      siteOrHttps.test(href) ? link(href, label, key) : label;
    const tags = Object.fromEntries(
      Object.entries(inline).map(([name, href]) => [
        name,
        (label: ReactNode) => target(href, label, name),
      ]),
    );
    return {
      title: t(say('title'), named),
      body: t.rich(say('body'), { ...named, ...tags }),
      open: open && target(open, t(say('open'), named), 'open'),
    };
  };
}
