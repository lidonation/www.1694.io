import { createTranslator } from 'next-intl';
import en from '../../messages/en.json';
import de from '../../messages/de.json';
import sw from '../../messages/sw.json';
import vi from '../../messages/vi.json';
import ja from '../../messages/ja.json';
import zh from '../../messages/zh.json';

const catalogs = { en, de, sw, vi, ja, zh };
const frame = () => cy.get('main [data-directory-frame]').filter(':visible');
const results = () => frame().find('[data-directory-slot="directory-results"]');
const entries = () =>
  results().find('[data-testid^="drep-id-"]').filter(':visible');
const englishSentences = Object.values(en.directory.list).filter(
  (text) =>
    text.length > 16 && /[a-z]+ [a-z]+/i.test(text) && !text.includes('{'),
);

describe('Directory language coverage (#299)', () => {
  for (const [locale, messages] of Object.entries(catalogs)) {
    for (const width of [375, 1280]) {
      it(`${locale} at ${width}px: translated controls, states, metadata and unchanged source names`, () => {
        const t = createTranslator({ locale, messages: messages.directory });
        const visit = (state: string) => {
          cy.viewport(width, 1000);
          cy.visit(`/${locale}/dreps/list?s=${state}`, {
            onBeforeLoad(win) {
              win.localStorage.setItem(
                '1694.preferences',
                JSON.stringify({ v: 1, theme: 'light' }),
              );
            },
          });
        };
        const inspect = () => {
          cy.document().then((doc) =>
            expect(
              doc.documentElement.scrollWidth,
              'page fits viewport',
            ).to.be.at.most(width + 1),
          );
          frame()
            .find('button, [role="combobox"]')
            .filter(':visible')
            .each(($element) => {
              expect(
                $element[0].scrollWidth,
                `control fits: ${$element.text()}`,
              ).to.be.at.most($element[0].clientWidth + 1);
            });
          if (locale !== 'en')
            frame().then(($frame) => {
              const copy = $frame[0].cloneNode(true) as HTMLElement;
              copy
                .querySelectorAll('[translate="no"]')
                .forEach((node) => node.remove());
              for (const sentence of englishSentences)
                expect(copy.textContent).not.to.contain(sentence);
            });
        };
        visit('directory-layout-fixture');
        entries().should('have.length', 4);
        cy.title().should('contain', messages.directory.metaTitle);
        cy.get('meta[name="description"]').should(
          'have.attr',
          'content',
          messages.directory.lead,
        );
        frame().find('h1').should('have.text', messages.directory.title);
        frame()
          .contains('a', messages.directory.what)
          .should('have.attr', 'href', `/${locale}/dreps`);
        entries()
          .first()
          .find('a')
          .first()
          .should('contain.text', '山田 太郎')
          .and('have.attr', 'translate', 'no')
          .and('have.attr', 'lang', '');
        entries().eq(1).should('contain.text', messages.directory.list.abstain);
        entries()
          .eq(2)
          .should('contain.text', messages.directory.list.noConfidence);
        if (width === 375) {
          frame().contains('button', messages.directory.showAll).click();
          frame()
            .contains('button', messages.directory.showFewer)
            .should('have.attr', 'aria-expanded', 'true');
          frame()
            .contains('button', t('toolbar.filtersButton', { count: 0 }))
            .click();
          cy.get('[role="dialog"]').should(
            'contain.text',
            t('toolbar.show', { count: 1224 }),
          );
          cy.get('[role="dialog"]')
            .contains('label', messages.directory.toolbar.options.active)
            .click();
          cy.get('[role="dialog"]')
            .contains('button', t('toolbar.show', { count: 1224 }))
            .click();
          frame()
            .contains('button', t('toolbar.filtersButton', { count: 1 }))
            .should('be.visible');
        } else {
          frame()
            .find('thead button')
            .first()
            .should('have.text', messages.directory.list.power);
        }
        inspect();
        entries().first().find('button[aria-label]').first().click();
        cy.contains(messages.directory.idControls.title).should('be.visible');
        frame()
          .should('have.length', 1)
          .screenshot(`directory-language-${locale}-${width}`);
        cy.get('body').type('{esc}');
        for (const state of ['empty', 'error', 'stale', 'names5']) {
          visit(`directory-state-${state}`);
          const expected = {
            empty: messages.directory.list.noMatches,
            error: messages.directory.list.couldNotLoad,
            stale: messages.directory.list.stale,
            names5: messages.directory.list.namesUnavailable,
          }[state];
          results().contains(expected!).should('be.visible');
          if (state === 'stale')
            results()
              .contains('button', messages.directory.list.checkAgain)
              .should('be.visible');
          if (state === 'names5')
            entries()
              .first()
              .should('contain.text', messages.directory.list.nameNotLoaded);
          inspect();
        }
      });
    }
  }
});
