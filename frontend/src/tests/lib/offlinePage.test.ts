import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { expect, test } from 'vitest';
import { locales } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { offlinePage } from '@/lib/offlinePage';

const html = await offlinePage();

function open(path: string, stored?: object, page = html) {
  const { document } = new JSDOM(page, {
    url: `https://www.1694.io${path}`,
    runScripts: 'dangerously',
    beforeParse(window) {
      window.matchMedia = () => ({ matches: false }) as MediaQueryList;
      if (stored)
        window.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({ v: 1, ...stored }),
        );
    },
  }).window;
  return document;
}

test.each(locales.variants)('is written in the language of /%s', async (l) => {
  const copy = (await getLocaleMessages(l)).offlinePage as Record<
    string,
    string
  >;
  const document = open(`/${l}/dreps/list`);
  expect(document.documentElement.lang).toBe(l);
  expect(document.title).toBe(`${copy.title} | 1694.io`);
  expect(document.querySelector('h1')?.textContent).toBe(copy.title);
  expect(document.body.textContent).toContain(copy.body);
  const buttons = document.querySelectorAll('button');
  expect(buttons).toHaveLength(1);
  expect(buttons[0].textContent).toBe(copy.retry);
  expect(buttons[0].getAttribute('onclick')).toBe('location.reload()');
  const link = document.querySelector('a')!;
  expect(link.textContent).toBe(copy.saved);
  expect(link.getAttribute('href')).toBe(`/${l}/saved`);
  expect(link.hidden).toBe(true);
});

test('uses the saved language and theme where the address has none', () => {
  const { documentElement } = open('/', { language: 'sw', theme: 'dark' });
  expect(documentElement.lang).toBe('sw');
  expect(documentElement.dataset.theme).toBe('dark');
});

test('tries again by itself once the connection is back', () => {
  // jsdom cannot reload, so the page marks itself instead.
  const page = html.replaceAll('location.reload()', 'window.reloads = 1');
  const window = open('/en', undefined, page).defaultView!;
  expect(window).not.toHaveProperty('reloads');
  window.dispatchEvent(new window.Event('online'));
  expect(window).toHaveProperty('reloads', 1);
});

test('needs no other file and follows the design tokens', () => {
  // The one link goes to a page, not to a file.
  expect(html.replace(' href="/en/saved"', '')).not.toMatch(
    /\b(src|href)=|url\(|@import/,
  );
  const tokens = readFileSync('src/assets/styles/tokens.css', 'utf8');
  const [light, dark] = html.split("[data-theme='dark']");
  const [lightTokens, darkTokens] = tokens.split("[data-theme='dark'] {");
  for (const [page, theme] of [
    [light, lightTokens],
    [dark, darkTokens.split('}')[0]],
  ]) {
    const colors = [...page.matchAll(/(--[a-z-]+):(#[0-9a-f]{6})/g)];
    expect(colors).toHaveLength(6);
    for (const [, name, value] of colors)
      expect(theme).toContain(`${name}: ${value};`);
  }
});
