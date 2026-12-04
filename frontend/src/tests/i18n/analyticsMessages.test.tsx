import {
  parse,
  TYPE,
  type MessageFormatElement,
} from '@formatjs/icu-messageformat-parser';
import { analyticsIntentionalEnglish } from './analyticsIntentionalEnglish';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { createTranslator } from 'next-intl';
import { catalogLeaves, icuArguments } from './catalogGuards';

function argumentUses(message: string) {
  const uses: string[] = [];
  function visit(elements: MessageFormatElement[]) {
    for (const element of elements) {
      if (element.type === TYPE.literal || element.type === TYPE.pound)
        continue;
      uses.push(
        `${element.type === TYPE.tag ? 'tag' : 'arg'}:${element.value}`,
      );
      if (element.type === TYPE.plural || element.type === TYPE.select)
        for (const option of Object.values(element.options))
          visit(option.value);
      if (element.type === TYPE.tag) visit(element.children);
    }
  }
  visit(parse(message));
  return uses.sort();
}

const catalog = (locale: string) =>
  JSON.parse(
    readFileSync(
      resolve(import.meta.dirname, '../../../messages', `${locale}.json`),
      'utf8',
    ),
  );
const parts = ['treasury', 'dreps', 'actions', 'bodies', 'delegation', 'chart'];

test.each(['en', 'de', 'sw', 'vi', 'ja', 'zh'])(
  '%s contains the complete unified Analytics catalog',
  (locale) => {
    const source = catalog('en').analytics;
    const messages = catalog(locale).analytics;
    expect(messages).toBeDefined();
    for (const part of parts) expect(messages[part], part).toBeDefined();
    const english = catalogLeaves(source);
    const translated = catalogLeaves(messages);
    expect(Object.keys(translated).sort()).toEqual(Object.keys(english).sort());
    expect(Object.keys(english).length).toBeGreaterThanOrEqual(400);
    for (const [key, value] of Object.entries(english)) {
      expect(translated[key].trim(), key).not.toBe('');
      expect(icuArguments(translated[key]), key).toEqual(icuArguments(value));
      expect(argumentUses(translated[key]), key).toEqual(argumentUses(value));
    }
    const t = createTranslator({ locale, messages });
    const sentence = t('treasury.limitSentence', {
      withdrawn: '₳ 7',
      limit: '₳ 9',
      passed: 11,
      epochs: 22,
    });
    for (const value of ['₳ 7', '₳ 9', '11', '22'])
      expect(sentence).toContain(value);
  },
);

test('Analytics has no English-only shadow catalogs', () => {
  for (const file of [
    'treasury',
    'analytics-charts',
    'analytics-dreps',
    'analytics-actions',
    'analytics-bodies',
    'analytics-delegation',
  ])
    expect(
      existsSync(
        resolve(import.meta.dirname, '../../../messages', `${file}.en.json`),
      ),
      file,
    ).toBe(false);
});

test.each(['de', 'sw', 'vi', 'ja', 'zh'])(
  '%s only retains inventoried Analytics cognates, protocol names and value-only patterns',
  (locale) => {
    const source = catalogLeaves(catalog('en').analytics);
    const translated = catalogLeaves(catalog(locale).analytics);
    const same = Object.fromEntries(
      Object.entries(source)
        .filter(([key, value]) => value === translated[key])
        .map(([key, value]) => [`analytics.${key}`, value]),
    );
    expect(same).toEqual(analyticsIntentionalEnglish[locale]);
    const baseline = JSON.parse(
      readFileSync(
        resolve(import.meta.dirname, '../../../messages/known-english.json'),
        'utf8',
      ),
    )[locale];
    for (const key of Object.keys(same)) expect(baseline).toContain(key);
    for (const value of Object.values(same)) {
      expect([
        'DReps',
        'DRep',
        'Treasury',
        'Delegation',
        'Epoch',
        'Epoch {epoch}.',
        '{series}: {value}',
        '{item} · {figures}',
        '{epoch}. {figures}',
        '{value} · {share}',
      ]).toContain(value);
    }
  },
);

test('Net Change Limit order follows the locale, not positional epoch substitutions', () => {
  for (const locale of ['ja', 'zh']) {
    const t = createTranslator({ locale, messages: catalog(locale).analytics });
    const sentence = t('treasury.limitSentence', {
      withdrawn: '₳ 7',
      limit: '₳ 9',
      passed: 11,
      epochs: 22,
    });
    expect(sentence.indexOf('22')).toBeLessThan(sentence.indexOf('11'));
  }
});

test('Chinese size-band labels keep the 500 ada upper edge exclusive', () => {
  const messages = catalog('zh').analytics.delegation;
  for (const label of [
    messages.small,
    messages.under500,
    messages.bandsLong.under500,
  ]) {
    expect(label).toMatch(/低于|小于|不足/);
    expect(label).not.toContain('以下');
  }
});
