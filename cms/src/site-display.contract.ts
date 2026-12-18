export const siteDisplayLocales = ['en', 'de', 'ja', 'sw', 'zh', 'vi'] as const;
export const noticeTargets = ['help', 'cip1694'] as const;
export const footerHosts = {
  cardano: ['cardano.org'],
  intersect: ['www.intersectmbo.org'],
  catalystExplorer: ['catalystexplorer.com'],
  lidoNation: ['www.lidonation.com'],
  sourceCode: ['gitlab.2lovelaces.io'],
  support: ['www.lidonation.com', 'www.intersectmbo.org'],
} as const;

export type FooterKey = keyof typeof footerHosts;
type Language = typeof siteDisplayLocales[number];
type NoticeTarget = typeof noticeTargets[number];
type DisplayDocument = {
  _status?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  noticeEnabled?: boolean | null;
  noticeTarget?: string | null;
  copy?: Partial<Record<Language, { message?: string | null; linkLabel?: string | null } | null>> | null;
  footerLinks?: Partial<Record<FooterKey, string | null>> | null;
};

export function validFooterUrl(key: FooterKey, value: string): boolean {
  const match = /^https:\/\/([a-z0-9.-]+)(\/(?:[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\/)*(?:[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*)?)?$/.exec(value);
  if (!match || match[0] !== value || value.length > 300 || !footerHosts[key].some((host) => host === match[1])) return false;
  if (key !== 'sourceCode') return true;
  return /^\/voltaire\/www\.1694\.io(?:\/(?:-\/(?:issues|releases|work_items)\/?)?)?$/.test(match[2] ?? '');
}

function copyText(value: string | null | undefined, max: number) {
  const text = value?.trim();
  return text && text.length <= max ? text : null;
}

function localizedNotice(doc: DisplayDocument, language: Language) {
  const message = copyText(doc.copy?.[language]?.message, 280);
  const target = noticeTargets.find((choice) => choice === doc.noticeTarget);
  const label = copyText(doc.copy?.[language]?.linkLabel, 80);
  if (!message || (doc.noticeTarget && (!target || !label))) return null;
  return { language, message, link: target && label ? { target, label } : null };
}

function schedule(doc: DisplayDocument) {
  const start = Date.parse(doc.startsAt ?? '');
  const end = Date.parse(doc.endsAt ?? '');
  return Number.isFinite(start) && Number.isFinite(end) && start < end ? { start, end } : null;
}

export function validateNotice(doc: DisplayDocument) {
  if (!doc.noticeEnabled) return null;
  if (!schedule(doc)) return 'Choose a start and an end, with the end after the start.';
  if (!localizedNotice(doc, 'en')) return 'Enter an English message and, if a destination is selected, an English link label.';
  return null;
}

export function projectSiteDisplay(doc: DisplayDocument | null, locale: string, now: number) {
  const footerLinks: Partial<Record<FooterKey, string>> = {};
  let notice: (NonNullable<ReturnType<typeof localizedNotice>> & { endsAt: string }) | null = null;
  if (doc?._status === 'published') {
    for (const key of Object.keys(footerHosts) as FooterKey[]) {
      const href = doc.footerLinks?.[key];
      if (href && validFooterUrl(key, href)) footerLinks[key] = href;
    }
    const window = doc.noticeEnabled ? schedule(doc) : null;
    if (window && now >= window.start && now < window.end) {
      const language = siteDisplayLocales.find((item) => item === locale) ?? 'en';
      const copy = localizedNotice(doc, language) ?? localizedNotice(doc, 'en');
      if (copy) notice = { ...copy, endsAt: new Date(window.end).toISOString() };
    }
  }
  return { notice, footerLinks };
}
