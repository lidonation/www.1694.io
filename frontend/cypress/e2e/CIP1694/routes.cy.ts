describe('CIP-1694 and governance routes', () => {
  beforeEach(() => {
    cy.intercept('GET', 'https://api.github.com/**', []);
  });

  it('serves the live Governance Pulse as a non-indexable page in the shell', () => {
    const path = '/en/cardano-governance-pulse';
    cy.request(path).then(({ status, body }) => {
      expect(status).to.eq(200);
      expect(body).to.contain('noindex');
    });
    cy.viewport(375, 812);
    cy.visit(path);
    cy.title().should('eq', 'Governance Pulse | 1694.io');
    cy.get('meta[name="robots"]')
      .should('have.attr', 'content')
      .and('contain', 'noindex');
    cy.get('main')
      .should('have.length', 1)
      .within(() => {
        cy.get('h1')
          .should('have.length', 1)
          .and('have.text', 'Governance Pulse');
        cy.contains('p', 'Votes, notes and delegations from every DRep').should(
          'be.visible',
        );
        cy.get('nav[aria-label="Breadcrumb"] [aria-current="page"]').should(
          'have.text',
          'Pulse',
        );
        cy.contains('button', 'Pause updates').should('be.visible');
      });
    cy.document().then((doc) => {
      expect(doc.documentElement.scrollWidth).to.be.at.most(
        doc.documentElement.clientWidth,
      );
    });
    cy.viewport(1280, 900);
    cy.window().then((win) =>
      win.document.documentElement.setAttribute('data-theme', 'dark'),
    );
    cy.get('main h1').should('be.visible');
    cy.contains('main nav[aria-label="Breadcrumb"] a', 'Home')
      .should('be.visible')
      .click();
    cy.location('pathname').should('eq', '/en');
    cy.get('#motivation').should('not.exist');
  });

  it('preserves locale, query and known fragment, but leaves home and unknown fragments alone', () => {
    cy.visit('/en/#motivation');
    cy.location('pathname', { timeout: 10000 }).should(
      'eq',
      '/en/learn/cip-1694',
    );
    cy.location('hash').should('eq', '#motivation');
    cy.get('#motivation').should('exist');
    cy.get('#motivation-why-is-this-cip-necessary').should('be.visible');
    cy.title().should('eq', 'CIP-1694 | 1694.io');
    cy.visit('/de?source=bookmark#%73ummary');
    cy.location('pathname', { timeout: 10000 }).should(
      'eq',
      '/de/learn/cip-1694',
    );
    cy.location('search').should('eq', '?source=bookmark');
    cy.location('hash').should('eq', '#summary');
    cy.visit('/en/');
    cy.location('pathname').should('match', /^\/en\/?$/);
    cy.title().should(
      'eq',
      'Cardano Voltaire Governance & Treasury Explorer | 1694.io',
    );
    cy.get('#motivation').should('not.exist');
    cy.window().then((win) => {
      win.location.hash = 'not-a-cip-section';
    });
    cy.location('pathname').should('match', /^\/en\/?$/);
    cy.location('hash').should('eq', '#not-a-cip-section');
  });

  it('opens the canonical Constitution route from Learn, never the unshipped shorter route', () => {
    cy.viewport(1280, 900);
    cy.visit('/en');
    cy.get('header').contains('button', 'Learn').click();
    cy.get(
      'header a[href="/en/learn/cardano-governance-constitution"]',
    ).click();
    cy.location('pathname').should(
      'eq',
      '/en/learn/cardano-governance-constitution',
    );
    cy.get('main h1').should('have.text', 'Cardano Constitution');
    cy.request({ url: '/en/learn/constitution', failOnStatusCode: false })
      .its('status')
      .should('eq', 404);
  });
});
