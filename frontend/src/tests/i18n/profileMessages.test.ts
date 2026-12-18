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

const namespaces = [
  'voter',
  'profileStates',
  'profileFrame',
  'profileEdit',
  'profilePublic',
  'profileScorecard',
  'delegators',
  'claimEntry',
  'profileOwner',
  'profileMetadata',
  'profileReview',
  'profileHosting',
] as const;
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
const source = leaves(Object.fromEntries(namespaces.map((ns) => [ns, en[ns]])));
const invariant = new Set([
  'profileFrame.metaTitle',
  'voter.drep',
  'profileReview.drep',
  'profileHosting.drep',
  'profileHosting.roleSigning.drep',
]);
const germanInvariant = new Set([
  'profileEdit.links',
  'profileEdit.linkNumber',
  'profilePublic.links',
  'profileReview.linkNumber',
  'profileReview.fields.givenName',
]);

describe.each(Object.entries(catalogs))(
  '%s Phase 7 messages',
  (locale, catalog) => {
    const translated = leaves(
      Object.fromEntries(namespaces.map((ns) => [ns, catalog[ns]])),
    );
    test('every screen, metadata and accessible message retains its keys and ICU arguments', () => {
      expect(Object.keys(translated).sort()).toEqual(
        Object.keys(source).sort(),
      );
      for (const [key, message] of Object.entries(source)) {
        expect(translated[key].trim(), key).not.toBe('');
        expect(argumentsOf(translated[key]), key).toEqual(argumentsOf(message));
        for (const token of ['DRep', 'CIP-129', 'IPFS', 'JSON-LD', 'ada']) {
          if (new RegExp(`\\b${token}\\b`).test(message))
            expect(translated[key], key).toContain(token);
        }
      }
    });
    test('has no accidental English fallback outside narrow invariant labels', () => {
      if (locale === 'en') return;
      const unchanged = Object.keys(source).filter(
        (key) =>
          source[key] === translated[key] &&
          !invariant.has(key) &&
          !(locale === 'de' && germanInvariant.has(key)),
      );
      expect(unchanged).toEqual([]);
      for (const [key, message] of Object.entries(source)) {
        for (const sentence of message
          .split(/(?<=[.!?])\s+/)
          .filter((part) => part.length > 30 && /[a-z]+ [a-z]+/i.test(part)))
          expect(translated[key], key).not.toContain(sentence);
      }
    });
    test.each([0, 1, 2, 37, 12345])(
      'renders every message and plural at %i without errors',
      (count) => {
        const errors: unknown[] = [];
        const t = createTranslator({
          locale,
          messages: catalog,
          onError: (error) => errors.push(error),
        });
        for (const [key, message] of Object.entries(source)) {
          const values = Object.fromEntries(
            argumentsOf(message).map((name) => [
              name,
              [
                'count',
                'epoch',
                'epochs',
                'number',
                'max',
                'voted',
                'total',
              ].includes(name)
                ? count
                : `fixture_${name}`,
            ]),
          );
          expect(
            t.rich(key as Parameters<typeof t.rich>[0], {
              ...values,
              date: () => 'fixture_date',
            }),
            key,
          ).not.toBe(key);
        }
        for (const key of Object.keys(source).filter((key) =>
          /\{count, plural,/.test(source[key]),
        )) {
          expect(translated[key], key).toMatch(/\{count, plural,/);
          expect(t(key as Parameters<typeof t>[0], { count }), key).toContain(
            new Intl.NumberFormat(locale).format(count),
          );
          if (['ja', 'zh', 'vi'].includes(locale))
            expect(translated[key], key).not.toMatch(
              /\b(one|few|many|two|zero)\s*\{/,
            );
        }
        expect(errors).toEqual([]);
      },
    );
  },
);

test('German Phase 7 uses the directory voting-power term', () => {
  expect(de.profileStates.votingPower).toBe(de.directory.list.power);
  for (const namespace of namespaces)
    expect(JSON.stringify(de[namespace])).not.toContain('Stimmkraft');
});

test.each(Object.entries(catalogs))(
  '%s publishing disclosures remain whole sentences',
  (locale, catalog) => {
    const segmenter = new Intl.Segmenter(locale, { granularity: 'sentence' });
    for (const key of ['public', 'hosting', 'transaction'] as const) {
      expect(
        [...segmenter.segment(catalog.profileReview[key])],
        key,
      ).toHaveLength(1);
    }
  },
);
