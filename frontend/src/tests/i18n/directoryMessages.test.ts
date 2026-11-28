import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { createTranslator } from 'next-intl';
import {
  parse,
  TYPE,
  type MessageFormatElement,
} from '@formatjs/icu-messageformat-parser';
import { describe, expect, test } from 'vitest';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import ja from '../../../messages/ja.json';
import zh from '../../../messages/zh.json';

const catalogs = { en, de, sw, vi, ja, zh };
function leaves(value: object, prefix = ''): Record<string, string> {
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return typeof child === 'string'
        ? [[path, child]]
        : Object.entries(leaves(child, path));
    }),
  );
}
// Walk the ICU AST: option bodies are literals, not interpolation arguments.
function argumentsOf(message: string): string[] {
  const names = new Set<string>();
  function visit(elements: MessageFormatElement[]) {
    for (const element of elements) {
      if (element.type === TYPE.literal || element.type === TYPE.pound)
        continue;
      if (element.type !== TYPE.tag) names.add(element.value);
      if (element.type === TYPE.plural || element.type === TYPE.select)
        for (const option of Object.values(element.options))
          visit(option.value);
      if (element.type === TYPE.tag) visit(element.children);
    }
  }
  visit(parse(message));
  return [...names].sort();
}
const source = leaves(en.directory);
const countKeys = [
  'count',
  'countFiltered',
  'countSearch',
  'toolbar.show',
] as const;
const invariant = new Set(['title', 'list.drep', 'toolbar.chip']);
const germanInvariant = new Set([
  'count',
  'toolbar.groups.onChainStatus',
  'list.status',
  'top',
]);

describe.each(Object.entries(catalogs))(
  '%s directory messages',
  (locale, catalog) => {
    const translated = leaves(catalog.directory);
    test('has every directory key, nonempty content and exactly the English ICU arguments', () => {
      expect(Object.keys(translated).sort()).toEqual(
        Object.keys(source).sort(),
      );
      for (const [key, message] of Object.entries(source)) {
        expect(translated[key].trim(), key).not.toBe('');
        expect(argumentsOf(translated[key]), key).toEqual(argumentsOf(message));
        if (key === 'list.delegatesTo')
          expect(translated[key]).toContain('<source>{name}</source>');
      }
    });
    test('has no English fallback sentences; only narrow invariant labels are allowed', () => {
      if (locale === 'en') return;
      for (const [key, message] of Object.entries(source)) {
        if (invariant.has(key) || (locale === 'de' && germanInvariant.has(key)))
          continue;
        expect(translated[key], key).not.toBe(message);
        for (const sentence of message
          .split(/(?<=[.!?])\s+/)
          .filter((part) => part.length > 20 && /[a-z]+ [a-z]+/i.test(part))) {
          expect(translated[key], `${key}: ${sentence}`).not.toContain(
            sentence,
          );
        }
      }
    });
    test.each([0, 1, 2, 37])(
      'formats every message and plural at count %i without fallback',
      (count) => {
        const errors: unknown[] = [];
        const t = createTranslator({
          locale,
          messages: catalog.directory,
          onError: (error) => errors.push(error),
        });
        const number = new Intl.NumberFormat(locale).format(count);
        for (const [key, message] of Object.entries(source)) {
          const values = Object.fromEntries(
            argumentsOf(message).map((name) => [
              name,
              ['count', 'page', 'epoch', 'epochs'].includes(name)
                ? count
                : `fixture_${name}`,
            ]),
          );
          const result = renderToStaticMarkup(
            createElement(
              'span',
              null,
              t.rich(key as Parameters<typeof t.rich>[0], {
                ...values,
                source: (chunks) => chunks,
              }),
            ),
          );
          expect(result, key).not.toBe(key);
          for (const name of argumentsOf(message).filter(
            (name) => !['count', 'page', 'epoch', 'epochs'].includes(name),
          ))
            expect(result, key).toContain(`fixture_${name}`);
        }
        for (const key of countKeys) {
          expect(translated[key], key).toMatch(/^\{count, plural,/);
          expect(t(key, { count, query: 'Amina' }), key).toContain(number);
          if (['ja', 'zh', 'vi'].includes(locale))
            expect(translated[key]).not.toMatch(
              /\b(one|few|many|two|zero)\s*\{/,
            );
        }
        if (locale === 'en')
          expect(t('countFiltered', { count })).toBe(
            `${count} ${count === 1 ? 'DRep matches' : 'DReps match'}`,
          );
        if (locale === 'sw')
          expect(t('count', { count })).toBe(`DRep ${count}`);
        expect(errors).toEqual([]);
      },
    );
  },
);

test('German home and directory consistently use Stimmgewicht', () => {
  expect(de.homeOpening.voting).toBe('Stimmgewicht');
  expect(de.directory.list.power).toBe(de.homeOpening.voting);
  expect(de.directory.sortValues.voting_power).toBe(de.homeOpening.voting);
  expect(JSON.stringify(de.directory)).not.toContain('Stimmkraft');
});

test('German directory addresses the reader informally, like its lead and recovery copy', () => {
  const list = de.directory.list;
  for (const key of ['yourDRep', 'delegatesTo'] as const)
    expect(list[key], key).not.toMatch(/^(Sie|Ihr)\b/);
  expect(list.yourDRep).toBe('Dein DRep');
  expect(list.delegatesTo).toBe('Du delegierst an <source>{name}</source>');
});
