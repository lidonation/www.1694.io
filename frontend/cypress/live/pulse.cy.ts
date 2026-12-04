import 'cypress-axe';
import { setThemePreference } from '../support/accountFixtures';
import { wcagAaScan } from '../support/axe';

const path = '/en/cardano-governance-pulse';
const open = () => {
  cy.visit(path);
  cy.get('[data-pulse-hydrated=true]').should('exist');
  cy.get('[data-entry-id]').should('have.length.greaterThan', 0);
};

describe('Read-only Pulse live acceptance (#553)', () => {
  beforeEach(() => {
    const api = new URL(Cypress.expose('pulseApiUrl') as string);
    cy.intercept({ hostname: api.hostname, middleware: true }, (request) => {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
        // Block application telemetry or session writes as well as user mutations.
        request.reply({ statusCode: 403, body: {} });
        return;
      }
      request.continue();
    });
    cy.viewport(1280, 900);
  });

  it('identifies the network and agrees with the chain epoch', () => {
    open();
    const network =
      Cypress.expose('pulseNetwork') === 'preview' ? 'Preview' : 'Mainnet';
    cy.contains('.pulse-page header', network).should('be.visible');
    cy.request(
      `${Cypress.expose('pulseApiUrl')}/dreps/epochs/latest/parameters`,
    ).then(({ body }) => {
      const epoch: unknown = body?.epoch;
      expect(epoch, 'chain epoch from the API').to.be.a('number');
      cy.get('[data-pulse-figures] h2').should(
        'have.text',
        `Epoch ${(epoch as number).toLocaleString('en')} so far`,
      );
    });
  });

  it('renders the copied position outside hidden streaming containers in script-free source', () => {
    open();
    cy.get('[data-entry-id]')
      .first()
      .then(($entry) => {
        const key = $entry.attr('data-entry-id');
        const at = $entry
          .closest('[data-pulse-cursor]')
          .attr('data-pulse-cursor');
        expect(at, 'copied cursor').to.be.a('string').and.not.be.empty;
        expect(key, 'copied entry ID').to.be.a('string').and.not.be.empty;
        if (!at || !key) return;
        cy.request({
          url: `${path}?at=${encodeURIComponent(at)}`,
          headers: { Accept: 'text/html' },
        }).then(({ body }) => {
          const doc = new DOMParser().parseFromString(body, 'text/html');
          doc.querySelectorAll('script').forEach((script) => script.remove());
          const entry = [...doc.querySelectorAll('[data-entry-id]')].find(
            (item) => item.getAttribute('data-entry-id') === key,
          );
          // Not `.to.exist`: Cypress treats a detached parsed element as missing.
          expect(entry, `server-rendered ${key}`).not.to.eq(undefined);
          expect(
            entry?.closest('[hidden]'),
            'readable without streaming JavaScript',
          ).to.eq(null);
        });
      });
  });

  it('renders the complete page with no automated WCAG violations', () => {
    open();
    cy.contains('[data-pulse-figures] h2', 'so far').should('be.visible');
    cy.document().then((doc) => doc.fonts.ready);
    cy.injectAxe();
    cy.checkA11y(undefined, wcagAaScan);
  });

  it('captures the four reference widths in both themes without horizontal overflow', () => {
    for (const width of [375, 768, 1280, 1536]) {
      for (const theme of ['light', 'dark']) {
        cy.viewport(width, 900);
        cy.visit(path, {
          onBeforeLoad: (win) => setThemePreference(win, theme),
        });
        cy.get('[data-pulse-hydrated=true]').should('exist');
        cy.contains('[data-pulse-figures] h2', 'so far').should('be.visible');
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.document().then((doc) => {
          expect(doc.documentElement.scrollWidth).to.be.at.most(
            doc.documentElement.clientWidth,
          );
          return doc.fonts.ready;
        });
        cy.screenshot(`pulse-live-${width}-${theme}`, { capture: 'viewport' });
      }
    }
  });
});
