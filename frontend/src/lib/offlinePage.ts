import { locales, type Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { visitorLanguageScript } from '@/i18n/redirect';
import { siteTitle } from './brandMetadata';
import { escapeHtml } from './loopbackStatus';
import { themeInitScript } from './theme/bootstrap';

type Copy = { title: string; body: string; retry: string; saved: string };

// The page loads no other file, so the few design tokens it uses are copied
// here. `offlinePage.test.ts` compares them with tokens.css.
const style = `
:root{--surface-page:#f6f7fb;--text-primary:#0b1430;--action-primary:#0033ad;--action-primary-hover:#001f68;--action-on-primary:#ffffff;--focus-ring:#0033ad}
[data-theme='dark']{--surface-page:#0b1020;--text-primary:#eef1f8;--action-primary:#8fb0ff;--action-primary-hover:#b5cbff;--action-on-primary:#0b1020;--focus-ring:#8fb0ff}
[data-text-size='large']{font-size:112.5%}
[data-text-size='largest']{font-size:125%}
body{margin:0;background:var(--surface-page);color:var(--text-primary);font-family:'Source Sans 3',system-ui,sans-serif;line-height:1.5}
main{box-sizing:border-box;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:1rem;min-height:100vh;min-height:100dvh;max-width:36rem;margin:0 auto;padding:1.5rem;overflow-wrap:anywhere}
p,h1{margin:0}
h1{font-size:1.75rem;line-height:1.25}
button{min-height:2.75rem;padding:.25rem 1.25rem;border:0;border-radius:999px;background:var(--action-primary);color:var(--action-on-primary);font:inherit;font-weight:600;cursor:pointer}
button:hover{background:var(--action-primary-hover)}
a{color:var(--action-primary)}
button:focus-visible,a:focus-visible{outline:2px solid var(--focus-ring);outline-offset:2px}`;

// Self-contained: serialized into the page.
function showCopy(copies: Record<string, Copy>, language: string) {
  const copy = copies[language];
  document.documentElement.lang = language;
  document.title = document.title.replace(copies.en.title, () => copy.title);
  for (const key of ['title', 'body', 'retry', 'saved'] as const)
    document.getElementById(key)!.textContent = copy[key];
  document.getElementById('saved')!.setAttribute('href', `/${language}/saved`);
}

/**
 * What the service worker answers when the site cannot be reached (#895). Like
 * the browser's own error page, it tries again once the connection is back. The
 * worker shows the link when something was chosen to be read offline (#898).
 */
export async function offlinePage(): Promise<string> {
  const copies = Object.fromEntries(
    await Promise.all(
      locales.variants.map(async (locale) => [
        locale,
        (await getLocaleMessages(locale)).offlinePage,
      ]),
    ),
  ) as Record<Locale, Copy>;
  const { title, body, retry, saved } = copies[locales.defaultLocale];
  const json = JSON.stringify(copies).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="${locales.defaultLocale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="robots" content="noindex"><title>${escapeHtml(siteTitle(title))}</title><style>${style}</style><script>${themeInitScript}</script></head><body><main><h1 id="title">${escapeHtml(title)}</h1><p id="body">${escapeHtml(body)}</p><button id="retry" type="button" onclick="location.reload()">${escapeHtml(retry)}</button><a id="saved" hidden href="/${locales.defaultLocale}/saved">${escapeHtml(saved)}</a></main><script>(${showCopy.toString()})(${json}, ${visitorLanguageScript});addEventListener('online', () => location.reload());</script></body></html>`;
}
