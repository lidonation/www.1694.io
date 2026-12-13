import 'cypress-axe';
const path = '/en/cardano-governance-actions';
function fixture(
  state: {
    status?: number;
    empty?: boolean;
    stale?: boolean;
    delay?: number;
  } = {},
) {
  return cy.request(
    'POST',
    `${Cypress.expose('backendUrl')}/__action-list-fixture`,
    state,
  );
}
function visit(query = '', theme = 'light') {
  cy.visit(path + query, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.get('[data-on-chain-list] input[type="search"]').should('be.visible');
  cy.get('html').invoke('attr', 'data-theme', theme);
}
function rows() {
  return cy.get(
    '[data-on-chain-list] [data-content-reveal] table:visible tbody > tr, [data-on-chain-list] [data-content-reveal] > ul:visible > li',
  );
}
function bodyState(query: string, text: string, indexable = false) {
  cy.request(path + query).then(({ body, status }) => {
    const doc = new DOMParser().parseFromString(body, 'text/html');
    expect(status).to.equal(200);
    // Read actual HTML nodes, not serialized RSC data in script elements.
    doc.querySelectorAll('script').forEach((node) => node.remove());
    expect(doc.body.textContent).to.contain(text);
    expect(
      doc.querySelector('meta[name="robots"]')?.getAttribute('content'),
    ).to.equal(indexable ? 'index, follow' : 'noindex, follow');
    expect(doc.querySelector('[itemprop="datePublished"]')).to.equal(null);
  });
}
describe('On chain states (#418)', () => {
  beforeEach(() => {
    fixture();
    cy.intercept('**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('**/epochs/latest/parameters', { epoch: 670 });
    cy.intercept('**/misc/epochs/first', { no: 0, start_time: 1506203091 });
  });
  afterEach(() => {
    fixture();
  });
  it('raw server states have honest body, headings, robots and normalized canonical URLs', () => {
    fixture({ empty: true });
    bodyState('', 'No governance actions yet');
    bodyState('?q=unmatched', 'No governance actions match');
    fixture({ stale: true });
    bodyState('', 'Data may be stale', true);
    cy.request(path).its('body').should('contain', 'Check again');
    fixture({ status: 503 });
    bodyState('', 'We could not load governance actions');
    cy.request(path).then(({ body }) => {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      expect(
        [...doc.querySelectorAll('[data-action-frame="list"] h1')].at(-1)
          ?.textContent,
      ).to.equal('We could not load governance actions');
      expect(doc.querySelector('[data-action-source]')).to.equal(null);
      expect(
        doc.querySelector('[data-on-chain-list]')?.textContent,
      ).not.to.contain('0 governance actions');
    });
    fixture();
    bodyState('?status=banana', 'status=banana');
    cy.request(path + '?status=banana').then(({ body, headers }) => {
      expect(headers['x-robots-tag']).to.equal('noindex, follow');
      const doc = new DOMParser().parseFromString(body, 'text/html');
      expect(
        doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      ).to.equal('https://www.1694.io' + path);
    });
    cy.request(path + '?status=voting&utm_source=x').then(
      ({ body, headers }) => {
        expect(headers['x-robots-tag']).to.equal('noindex, follow');
        const doc = new DOMParser().parseFromString(body, 'text/html');
        doc.querySelectorAll('script').forEach((node) => node.remove());
        expect(doc.body.textContent).not.to.contain('utm_source');
        expect(
          doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
        ).to.equal('https://www.1694.io' + path + '?status=voting');
      },
    );
  });
  it('resolved states are visible with hydration bundles blocked', () => {
    cy.intercept('**/_next/static/**/*.js', { statusCode: 200, body: '' });
    for (const state of [
      {
        fixture: { empty: true },
        query: '',
        text: 'No governance actions yet',
      },
      {
        fixture: {},
        query: '?q=unmatched',
        text: 'No governance actions match',
      },
      { fixture: { stale: true }, query: '', text: 'Data may be stale' },
      {
        fixture: { status: 503 },
        query: '',
        text: 'We could not load governance actions',
      },
      { fixture: {}, query: '?status=banana', text: 'status=banana' },
    ]) {
      fixture(state.fixture);
      cy.visit(path + state.query);
      cy.contains('[data-on-chain-list]', state.text).should('be.visible');
    }
  });
  it('first load keeps a usable toolbar and quiet skeletons under reduced motion', () => {
    fixture({ delay: 2000 });
    let observed = false;
    cy.then(() =>
      Cypress.automation('remote:debugger:protocol', {
        command: 'Emulation.setEmulatedMedia',
        params: {
          features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
        },
      }),
    );
    cy.visit(path + '?q=Amaru&status=enacted', {
      onBeforeLoad(win) {
        const observer = new win.MutationObserver(() => {
          const placeholders = [
            ...win.document.querySelectorAll(
              '[data-on-chain-list] [data-skeleton]',
            ),
          ];
          const input = win.document.querySelector<HTMLInputElement>(
            '[data-on-chain-list] input[type="search"]',
          );
          if (placeholders.length && input && !input.disabled) {
            observed = true;
            expect(input.value).to.equal('Amaru');
            for (const skeleton of placeholders)
              expect(win.getComputedStyle(skeleton).animationName).to.equal(
                'none',
              );
          }
        });
        observer.observe(win.document, { subtree: true, childList: true });
      },
    });
    rows().should('have.length', 10);
    cy.then(() =>
      expect(
        observed,
        'server loading skeleton and usable toolbar observed',
      ).to.equal(true),
    );
    cy.then(() =>
      Cypress.automation('remote:debugger:protocol', {
        command: 'Emulation.setEmulatedMedia',
        params: { features: [] },
      }),
    );
  });
  for (const width of [375, 768, 1280, 1536])
    for (const theme of ['light', 'dark'])
      it(`${width}px ${theme}: empty, no-match, outage, stale and dropped states are accessible and fit`, () => {
        cy.viewport(width, 1000);
        const states = [
          {
            fixture: { empty: true },
            query: '',
            text: 'No governance actions yet',
          },
          {
            fixture: {},
            query: '?q=unmatched',
            text: 'No governance actions match',
          },
          {
            fixture: { status: 503 },
            query: '',
            text: 'We could not load governance actions',
          },
          { fixture: { stale: true }, query: '', text: 'Data may be stale' },
          { fixture: {}, query: '?status=banana', text: 'status=banana' },
        ];
        for (const [index, state] of states.entries()) {
          fixture(state.fixture);
          visit(state.query, theme);
          cy.window().its('innerWidth').should('equal', width);
          cy.get('[data-on-chain-list]').should('contain.text', state.text);
          cy.document().then((doc) =>
            expect(doc.documentElement.scrollWidth).to.be.at.most(width),
          );
          cy.injectAxe();
          // Axe snapshots colors once: audit the settled reveal, not the
          // deliberately translucent 180ms entrance transition.
          cy.get('[data-on-chain-list]').should(($list) => {
            for (const reveal of $list[0].querySelectorAll(
              '[data-content-reveal]',
            ))
              expect(
                reveal.ownerDocument.defaultView!.getComputedStyle(reveal)
                  .opacity,
              ).to.equal('1');
          });
          cy.checkA11y('[data-on-chain-list]');
          cy.screenshot(`states-${index}-${width}-${theme}`, {
            capture: 'fullPage',
          });
        }
        cy.location('search').should('equal', '');
        rows().should('have.length', 10);
      });
  it('a server-side 503 recovers with Try again; stale survives a failed check until fresh success', () => {
    fixture({ status: 503 });
    visit();
    cy.get('[role="alert"]').should(
      'contain.text',
      'We could not load governance actions',
    );
    fixture();
    cy.contains('button', 'Try again').click();
    rows().should('have.length', 10);
    fixture({ stale: true });
    cy.reload();
    cy.get('[data-action-stale]').should('be.visible');
    fixture({ status: 503 });
    cy.contains('button', 'Check again').click();
    cy.get('[role="alert"]').should('be.visible');
    rows().should('have.length', 10);
    cy.get('[data-action-stale]').should('contain.text', 'Epoch 668');
    fixture({ stale: true });
    cy.contains('button', 'Check again').click();
    cy.get('[role="alert"]').should('not.exist');
    cy.get('[data-action-stale]').should('be.visible');
    fixture();
    cy.contains('button', 'Check again').click();
    cy.get('[data-action-stale]').should('not.exist');
  });
  for (const width of [375, 1280])
    it(`${width}px: next page keeps the last rows, announces its number and focuses the first new action`, () => {
      cy.viewport(width, 1000);
      visit();
      rows()
        .first()
        .invoke('text')
        .then((first) => {
          fixture({ delay: 1500 });
          cy.contains('a', 'Next').click();
          cy.get('[role="status"]').should('contain.text', 'Loading page 2…');
          rows().first().should('have.text', first);
          cy.location('search').should('contain', 'page=2');
          rows()
            .first()
            .should('not.have.text', first)
            .find('a')
            .first()
            .should('have.focus');
        });
    });
});
