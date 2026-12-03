import 'cypress-axe';
import './pageStates.cases';
import fixture from '../../fixtures/governance-action-route.json';
const list = '/en/cardano-governance-actions';
const path = `${list}/${fixture.record.id}`;
describe('governance action detail (#419)', () => {
  beforeEach(() => {
    cy.intercept('**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('**/epochs/latest/parameters', { epoch: 670 });
    cy.intercept('**/misc/epochs/first', { no: 0, start_time: 1506203091 });
  });
  it('server-renders public identity, summary metadata, status and votes without a wallet or JavaScript', () => {
    cy.request(path).then(({ body }) => {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      expect(doc.querySelectorAll('main h1')).to.have.length(1);
      expect(doc.querySelector('main h1')?.closest('[hidden]')).to.equal(null);
      expect(doc.querySelector('main h1')?.textContent).to.equal(
        fixture.record.title,
      );
      expect(
        doc.querySelector('meta[name="description"]')?.getAttribute('content'),
      ).to.equal(fixture.record.anchor.abstract);
      expect(
        doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      ).to.contain(path);
      expect(doc.querySelector('[data-action-main]')?.textContent)
        .to.contain('Voting happens on GovTool')
        .and.contain('Votes cast')
        .and.contain('1 did not vote')
        .and.contain('4 epochs left');
      const link = doc.querySelector('[data-action-main] a[target="_blank"]');
      expect(link?.getAttribute('href')).to.match(
        /^https:\/\/(preview\.)?gov.tools\//,
      );
      expect(link?.textContent).to.contain('Vote on GovTool');
    });
  });
  for (const width of [375, 768, 1024, 1280, 1536])
    for (const theme of ['light', 'dark'])
      it(`${width}px ${theme}: responsive frame, accessible steps, copies and breadcrumb return`, () => {
        cy.viewport(width, 1000);
        cy.visit(list);
        cy.get(`a[href="${path}"]`).filter(':visible').first().click();
        cy.location('pathname').should('equal', path);
        cy.get('html').invoke('attr', 'data-theme', theme);
        cy.get('[data-governance-action-detail]', { timeout: 15000 }).should(
          'have.attr',
          'data-action-interactive',
          'true',
        );
        cy.get('main h1').should('have.text', fixture.record.title);
        cy.get('[data-step="voting"]').should(
          'have.attr',
          'aria-current',
          'step',
        );
        cy.get('[data-step="ratification"]').should('contain', 'Not reached');
        cy.get('[data-action-columns]').then((el) => {
          const cols = getComputedStyle(el[0]).gridTemplateColumns.split(' ');
          expect(cols.length).to.equal(width >= 1024 ? 2 : 1);
          if (width >= 1024)
            expect(cols[1]).to.equal(width >= 1536 ? '400px' : '360px');
        });
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.window().then((win) =>
          cy
            .wrap(cy.stub(win.navigator.clipboard, 'writeText').resolves())
            .as('copy'),
        );
        cy.contains('button', 'Copy link').click();
        cy.get('@copy').should(
          'have.been.calledWith',
          `https://www.1694.io${path}`,
        );
        cy.screenshot(`419-action-${width}-${theme}`, { capture: 'fullPage' });
        cy.injectAxe();
        cy.checkA11y('[data-governance-action-detail]');
        cy.get('main nav').filter(':visible').contains('a', 'On chain').click();
        cy.location('pathname').should('equal', list);
      });
  for (const preference of ['1694', 'govtool', 'adastat'])
    it(`GovTool voting ignores ${preference} view preference`, () => {
      cy.visit(path, {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, governanceActionView: preference }),
          );
        },
      });
      cy.contains('Voting happens on GovTool').should('be.visible');
      cy.contains('a', 'Vote on GovTool').should(
        'have.attr',
        'target',
        '_blank',
      );
    });
});
