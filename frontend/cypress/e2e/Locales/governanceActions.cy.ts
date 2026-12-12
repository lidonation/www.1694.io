import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import ja from '../../../messages/ja.json';
import zh from '../../../messages/zh.json';
import fixture from '../../fixtures/governance-action-route.json';
import {
  actionBase,
  resetGovernanceFixtures,
  noGovernanceOverflow,
  noGovernanceFallback,
} from '../../support/governanceLocales';

const catalogs = { en, de, sw, vi, ja, zh };
for (const [locale, messages] of Object.entries(catalogs)) {
  describe(`${locale} governance actions (#425)`, () => {
    beforeEach(() => resetGovernanceFixtures());
    for (const width of [375, 1280])
      it(`list, action, Who voted and votes at ${width}px have translated UI, original source text and no overflow`, () => {
        cy.viewport(width, 1000);
        const list = `/${locale}${actionBase}`;
        const detail = `${list}/${fixture.record.id}`;
        cy.visit(list);
        cy.get('[data-on-chain-list] input[type="search"]').should(
          'have.attr',
          'placeholder',
          messages.governanceActionList.search,
        );
        cy.get('main h1').should(
          'have.text',
          messages.governanceActionRoutes.listTitle,
        );
        cy.contains('main', messages.governanceActionList.sourcePreview).should(
          'be.visible',
        );
        noGovernanceFallback(locale);
        noGovernanceOverflow(width);
        cy.screenshot(`425-${locale}-list-${width}`, { capture: 'fullPage' });
        cy.visit(detail);
        cy.get('[data-action-interactive]').should(
          'have.attr',
          'data-action-interactive',
          'true',
        );
        cy.get('main h1')
          .should('have.text', fixture.record.title)
          .and('have.attr', 'translate', 'no')
          .and('have.attr', 'lang', 'und');
        cy.contains(
          'main [translate="no"]',
          fixture.record.anchor.abstract,
        ).should('have.attr', 'lang', 'und');
        cy.contains('h2', messages.governanceActionCards.identity).should(
          'be.visible',
        );
        cy.contains('h2', messages.governanceActionVoters.title).should(
          'be.visible',
        );
        if (width < 768) {
          cy.contains(
            '[role="combobox"]:visible',
            messages.governanceActionVoters.bodyLabel,
          ).click();
          cy.contains(
            '[role="option"]',
            messages.governanceActionVoters.body.committee,
          ).click();
        } else
          cy.contains(
            '[role="tab"]',
            messages.governanceActionVoters.body.committee,
          ).click();
        noGovernanceFallback(locale);
        noGovernanceOverflow(width);
        cy.screenshot(`425-${locale}-action-${width}`, { capture: 'fullPage' });
        cy.visit(`${detail}/votes`);
        cy.get('main h1').should(
          'have.text',
          messages.governanceActionRoutes.votesTitle,
        );
        cy.get('[data-action-votes] input[type="search"]').should(
          'have.attr',
          'placeholder',
          messages.governanceActionVotes.search,
        );
        cy.contains('main', messages.governanceActionVotes.excluded).should(
          'be.visible',
        );
        noGovernanceFallback(locale);
        noGovernanceOverflow(width);
        cy.screenshot(`425-${locale}-votes-${width}`, { capture: 'fullPage' });
        for (const [url, title] of [
          [list, messages.governanceActionRoutes.listTitle],
          [detail, fixture.record.title],
          [`${detail}/votes`, messages.governanceActionRoutes.votesTitle],
        ])
          cy.request({ url, headers: { 'User-Agent': 'Twitterbot/1.0' } }).then(
            ({ body, headers }) => {
              const doc = new DOMParser().parseFromString(body, 'text/html');
              expect(doc.querySelector('title')?.textContent).to.contain(title);
              expect(
                doc
                  .querySelector('link[rel="canonical"]')
                  ?.getAttribute('href'),
              ).to.contain(url);
              expect(
                doc.querySelectorAll('link[rel="alternate"][hreflang]'),
              ).to.have.length(0);
              expect(String(headers.link ?? '')).not.to.contain('hreflang');
              if (url === detail)
                expect(
                  doc
                    .querySelector('meta[name="description"]')
                    ?.getAttribute('content'),
                ).to.equal(fixture.record.anchor.abstract);
            },
          );
      });
    it('localized no-match, vote failure and unknown headings remain honest HTTP responses', () => {
      const list = `/${locale}${actionBase}`;
      cy.visit(`${list}?q=no-such-action`);
      cy.contains('main', messages.governanceActionList.nothingMatches).should(
        'be.visible',
      );
      noGovernanceFallback(locale);
      for (const [id, status, key] of [
        [fixture.unknownId, 404, 'notFound'],
        [fixture.unavailableId, 503, 'unavailable'],
      ] as const)
        cy.request({ url: `${list}/${id}`, failOnStatusCode: false }).then(
          (response) => {
            expect(response.status).to.equal(status);
            const doc = new DOMParser().parseFromString(
              response.body,
              'text/html',
            );
            expect(doc.querySelector('main h1')?.textContent).to.equal(
              messages.governanceActionStates[key],
            );
            expect(doc.querySelector('title')?.textContent).to.contain(
              messages.governanceActionStates[key],
            );
            expect(response.headers['x-robots-tag']).to.contain('noindex');
          },
        );
      cy.visit(`${list}/${fixture.record.id}/votes?q=fixture-failed`);
      cy.contains('main', messages.governanceActionVoters.unavailable).should(
        'be.visible',
      );
      noGovernanceFallback(locale);
    });
  });
}
