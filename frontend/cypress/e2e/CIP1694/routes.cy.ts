const placeholders = [
  ['analytics', 'Analytics', 'Charts behind the Governance Outlook figures.'],
  [
    'cardano-governance-pulse',
    'Pulse',
    'The full activity feed: votes, notes and delegations.',
  ],
  [
    'learn/cardano-governance-constitution',
    'Constitution',
    'The constitution in force, its history and its guardrails.',
  ],
];

describe('reader and coming-later routes', () => {
  beforeEach(() => {
    cy.intercept('GET', 'https://api.github.com/**', []);
  });

  for (const [path, title, description] of placeholders) {
    it(`serves ${title} as an honest, non-indexable page in the shell`, () => {
      cy.request(`/en/${path}`).then(({ status, body }) => {
        expect(status).to.eq(200);
        expect(body).to.contain('noindex');
      });
      cy.viewport(375, 812);
      cy.visit(`/en/${path}`);
      cy.title().should('eq', `${title} | 1694.io`);
      cy.get('meta[name="robots"]')
        .should('have.attr', 'content')
        .and('contain', 'noindex');
      cy.get('main')
        .should('have.length', 1)
        .within(() => {
          cy.contains('Page to build later').should('be.visible');
          cy.get('h1').should('have.length', 1).and('have.text', title);
          cy.get('h2,h3,h4,h5,h6').should('not.exist');
          cy.get('p').should('have.text', description);
          cy.get('nav[aria-label="Breadcrumb"] [aria-current="page"]').should(
            'have.text',
            title,
          );
        });
      cy.assertHeadingHierarchy();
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
      cy.get('main').contains('a', 'Go to home').click();
      cy.location('pathname').should('eq', '/en');
      cy.get('#motivation').should('not.exist');
    });
  }

  it('preserves locale, query and known fragment, but leaves home and unknown fragments alone', () => {
    cy.visit('/en/#motivation');
    cy.location('pathname').should('eq', '/en/learn/cip-1694');
    cy.location('hash').should('eq', '#motivation');
    cy.get('#motivation').should('exist');
    cy.get('#motivation-why-is-this-cip-necessary').should('be.visible');
    cy.title().should('eq', 'CIP-1694 | 1694.io');
    cy.visit('/de/?source=bookmark#%73ummary');
    cy.location('pathname').should('eq', '/de/learn/cip-1694');
    cy.location('search').should('eq', '?source=bookmark');
    cy.location('hash').should('eq', '#summary');
    cy.visit('/en/');
    cy.location('pathname').should('match', /^\/en\/?$/);
    cy.title().should('eq', 'Home | 1694.io');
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
    cy.get('main h1').should('have.text', 'Constitution');
    cy.request({ url: '/en/learn/constitution', failOnStatusCode: false })
      .its('status')
      .should('eq', 404);
  });

  it('keeps the new routes available in all six locales', () => {
    for (const locale of ['en', 'de', 'ja', 'sw', 'zh', 'vi']) {
      cy.visit(`/${locale}/analytics`);
      cy.get('html').should('have.attr', 'lang', locale);
      cy.get('main h1').should('not.be.empty');
      cy.get('main a').last().should('have.attr', 'href', `/${locale}`);
    }
  });
});
