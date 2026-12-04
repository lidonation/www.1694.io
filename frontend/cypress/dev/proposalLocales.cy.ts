import { stubProposalShell } from '../support/proposalLocales';
import en from '../../messages/en.json';
import de from '../../messages/de.json';
import sw from '../../messages/sw.json';
import ja from '../../messages/ja.json';
import vi from '../../messages/vi.json';
import zh from '../../messages/zh.json';
const catalogs = { en, de, sw, ja, vi, zh };
for (const locale of ['en', 'de', 'sw', 'ja', 'vi', 'zh'] as const)
  for (const width of [375, 1280]) {
    it(`${locale} preserves source content and reflows at ${width}px`, () => {
      cy.viewport(width, 1000);
      stubProposalShell();
      cy.visit(`/${locale}/dev/weblate/proposals?surface=detail`);
      cy.get('[data-proposal-capture] h1').should(
        'contain.text',
        'A long source title',
      );
      cy.get('html').should('have.attr', 'lang', locale);
      cy.get('body').should((body) =>
        expect(body[0].scrollWidth).to.be.at.most(width),
      );
      if (locale !== 'en')
        cy.get('[data-proposal-capture]').should(
          'not.contain.text',
          en.proposalDetail.problem,
        );
      cy.visit(`/${locale}/dev/weblate/proposals?surface=frame`);
      cy.get('[data-proposal-capture]').should('contain.text', 'Intersect');
      cy.get('body').should((body) =>
        expect(body[0].scrollWidth).to.be.at.most(width),
      );
      const p = catalogs[locale].pollResponse;
      cy.visit(`/${locale}/dev/weblate/proposals?surface=poll`);
      cy.contains('label', p.yes).click();
      cy.contains('button', p.reviewButton).click();
      cy.get('[role=dialog] h2').should('have.text', p.review);
      cy.get('[role=dialog]').should((dialog) => {
        const rect = dialog[0].getBoundingClientRect();
        expect(rect.left).to.be.at.least(0);
        expect(rect.right).to.be.at.most(width);
      });
    });
  }
