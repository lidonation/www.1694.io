import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { NoticeLine, Notification } from '../../../types/commonTypes';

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
    const { kind, values, links = {}, lines = [], items } = content;
    const say = (part: string) => `${kind}.${part}` as 'newAction.title';
    if (!t.has(say('title')) || !t.has(say('body'))) return null;
    const name = (values: Record<string, string | number>) => {
      const named = { ...values };
      if (named.title === '' && kind === 'newPoll')
        named.title = t('untitledPoll');
      else if (named.title === '' && 'type' in named)
        named.title = t('untitledAction', named as { type: string });
      for (const key of ['vote', 'answer']) {
        const vote = named[key] as 'Yes';
        if (vote && voteName.has(vote)) named[key] = voteName(vote);
      }
      return named;
    };
    const named = name(values);
    const { open, ...inline } = links;
    const target = (href: string, label: ReactNode, key: string) =>
      siteOrHttps.test(href) ? link(href, label, key) : label;
    const tags = (links: Record<string, string>) =>
      Object.fromEntries(
        Object.entries(links).map(([name, href]) => [
          name,
          (label: ReactNode) => target(href, label, name),
        ]),
      );
    const list: NoticeLine[] = [...lines, ...(items?.list ?? [])];
    if (items?.hidden)
      list.push({
        text: 'more',
        values: { count: items.hidden },
        links: { all: items.all },
      });
    return {
      title: t(say('title'), named),
      body: t.rich(say('body'), { ...named, ...tags(inline) }),
      // A line this build has no wording for is left out rather than shown raw.
      lines: list
        .filter(({ text }) => t.has(say(text)))
        .map(({ text, values: own, links = {} }) =>
          t.rich(say(text), { ...name({ ...values, ...own }), ...tags(links) }),
        ),
      open: open && target(open, t(say('open'), named), 'open'),
    };
  };
}
