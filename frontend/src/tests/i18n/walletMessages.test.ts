import { createTranslator } from 'next-intl';
import { describe, expect, test } from 'vitest';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import ja from '../../../messages/ja.json';
import zh from '../../../messages/zh.json';

const namespaces = [
  'walletMenu',
  'walletSignIn',
  'cardanoSigner',
  'govToolSteps',
  'walletSession',
  'ownership',
  'delegationReview',
  'transactionResult',
  'delegationResult',
  'unsavedChanges',
  'sessionEnded',
] as const;
const catalogs = { en, de, sw, vi, ja, zh };
// Product/protocol names are not translated. German also uses “Wallet”.
const invariant = new Set([
  'walletSignIn.fileTab',
  'walletSignIn.mainnet',
  'walletSignIn.preview',
  'delegationReview.drepId',
]);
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
const source = leaves(Object.fromEntries(namespaces.map((ns) => [ns, en[ns]])));
const variables = (value: string) =>
  [...value.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();

describe.each(Object.entries(catalogs))(
  '%s wallet messages',
  (locale, catalog) => {
    const translated = leaves(
      Object.fromEntries(namespaces.map((ns) => [ns, catalog[ns]])),
    );
    test('every Phase 5 message exists, is nonempty and retains interpolation arguments', () => {
      expect(Object.keys(translated).sort()).toEqual(
        Object.keys(source).sort(),
      );
      for (const [key, english] of Object.entries(source)) {
        expect(translated[key].trim(), key).not.toBe('');
        expect(variables(translated[key]), key).toEqual(variables(english));
      }
    });
    test('only explicitly invariant names remain equal to English', () => {
      if (locale === 'en') return;
      const untranslated = Object.keys(source).filter(
        (key) =>
          translated[key] === source[key] &&
          !invariant.has(key) &&
          !(locale === 'de' && key === 'walletMenu.wallet'),
      );
      expect(untranslated).toEqual([]);
    });
    test('free signature labels stay consistent and distinct from paid transactions', () => {
      expect(catalog.cardanoSigner.badge).toBe(catalog.walletSignIn.signature);
      expect(catalog.delegationReview.badge).not.toBe(
        catalog.walletSignIn.signature,
      );
      expect(catalog.walletMenu.switchWallet).not.toBe(
        catalog.walletMenu.signOut,
      );
    });
    test('local signing keeps command flags, key paths and COSE field names literal', () => {
      for (const token of [
        'stake.skey',
        '--hashed',
        '--nopayload',
        '--include-secret',
      ]) {
        expect(catalog.cardanoSigner.localDescription).toContain(token);
      }
      for (const token of ['COSE_Sign1_hex', 'COSE_Key_hex']) {
        expect(catalog.cardanoSigner.invalidJSON).toContain(token);
      }
    });
    test('every message formats without missing arguments or ICU errors', () => {
      const errors: unknown[] = [];
      const t = createTranslator({
        locale,
        messages: catalog,
        onError: (error) => errors.push(error),
      });
      for (const key of Object.keys(source)) {
        const values = Object.fromEntries(
          variables(source[key]).map((name) => [name, `fixture_${name}`]),
        );
        const tags = Object.fromEntries(
          [...source[key].matchAll(/<(\w+)>/g)].map((match) => [
            match[1],
            () => `fixture_${match[1]}`,
          ]),
        );
        const result = t.markup(key as Parameters<typeof t>[0], {
          ...values,
          ...tags,
        });
        for (const name of variables(source[key]))
          expect(result, key).toContain(`fixture_${name}`);
      }
      expect(errors).toEqual([]);
    });
  },
);
