import { describe, expect, test } from 'vitest';
import { createTranslator } from 'next-intl';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';
import { catalogLeaves, englishCopies, icuArguments } from './catalogGuards';
import { notesNamespaces } from '../../../scripts/weblate/manifest.mjs';

const catalogs = { en, de, ja, sw, vi, zh };
const source: Record<string, Record<string, string>> = Object.fromEntries(
  [...notesNamespaces, 'globalNotes'].map((namespace) => [
    namespace,
    en[namespace as keyof typeof en] as Record<string, string>,
  ]),
);
describe('Notes canonical catalogs', () => {
  test.each(Object.entries(catalogs))(
    '%s contains the complete build inventory',
    (locale, catalog) => {
      for (const [namespace, messages] of Object.entries(source)) {
        const target = (catalog as Record<string, unknown>)[namespace];
        expect(target, namespace).toBeDefined();
        if (!target) continue;
        expect(Object.keys(target).sort(), namespace).toEqual(
          Object.keys(messages).sort(),
        );
        const leaves = catalogLeaves(target as object, namespace);
        if (locale !== 'en')
          expect(
            englishCopies(catalogLeaves(messages, namespace), leaves),
          ).toEqual([]);
        for (const [key, value] of Object.entries(messages)) {
          expect(
            icuArguments(leaves[`${namespace}.${key}`]),
            `${locale}:${namespace}.${key}`,
          ).toEqual(icuArguments(value));
        }
      }
    },
  );
  test.each(Object.entries(catalogs))(
    '%s renders response plurals and shared image labels',
    (locale, messages) => {
      const errors: unknown[] = [];
      const t = createTranslator({
        locale,
        messages,
        onError: (e) => errors.push(e),
      });
      for (const count of [0, 1, 2, 11]) {
        for (const [key, message] of Object.entries(catalogLeaves(source))) {
          const values = Object.fromEntries(
            icuArguments(message).map((identity) => {
              const [type, name] = identity.split(':');
              return [
                name,
                type === 'tag' ? (chunks: unknown) => chunks : count,
              ];
            }),
          );
          expect(
            t.rich(
              key as Parameters<typeof t.rich>[0],
              values as Parameters<typeof t.rich>[1],
            ),
            `${locale}:${key}:${count}`,
          ).toBeTruthy();
        }
        expect(t('noteResponses.more', { count })).not.toContain(
          'noteResponses.more',
        );
        expect(t('profileNotes.responses', { count })).not.toContain(
          'profileNotes.responses',
        );
        expect(t('noteDelete.warning', { count })).not.toContain(
          'noteDelete.warning',
        );
      }
      expect(
        t('noteResponses.hint', { addImage: t('noteResponses.addImage') }),
      ).toContain(t('noteResponses.addImage'));
      for (const kind of ['like', 'thumbsup', 'thumbsdown', 'rocket'] as const)
        expect(t(`noteResponses.${kind}`)).toEqual(t(`profileNotes.${kind}`));
      expect(t('noteComposer.draft')).toEqual(t('noteDraft.draft'));
      expect(t('noteComposer.everyone')).toEqual(t('noteDetail.everyone'));
      expect(t('profileNotes.everyone')).toEqual(t('noteDetail.everyone'));
      expect(t('noteComposer.delegators')).toEqual(t('noteDetail.delegators'));
      expect(t('profileNotes.delegatorsOnly')).toEqual(
        t('noteDetail.delegators'),
      );
      expect(t('profileNotes.onlyYou')).toEqual(t('noteDetail.myself'));
      for (const count of ['1.234', '1,234', '…'])
        expect(t('noteResponses.responses', { count })).toContain(count);
      expect(
        t('noteResponses.reactionLabel', {
          kind: t('noteResponses.like'),
          count: '1.234',
        }),
      ).toContain('1.234');
      expect(
        t('noteResponses.imageSize', { size: '14,2', limit: 10 }),
      ).toContain('14,2');

      expect(t('globalNotes.anonymous')).toEqual(t('profileNotes.anonymous'));
      expect(errors).toEqual([]);
    },
  );
});
