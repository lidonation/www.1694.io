import 'cypress-axe';
import detailFixture from '../../fixtures/governance-action-route.json';
const path = '/en/cardano-governance-actions';
const search = 'Search by title, action ID or transaction hash';
function visit(url = path, theme = 'light') {
  cy.visit(url, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme, governanceActionView: 'govtool' }),
      );
    },
  });
  cy.get('[data-on-chain-list] input[type="search"]').should('be.visible');
  // Typing before hydration is lost: React never sees the server field's input.
  cy.get('[data-on-chain-list][data-on-chain-hydrated=true]').should('exist');
}
function visibleResults() {
  return cy.get(
    '[data-on-chain-list] [data-content-reveal] table:visible tbody > tr, [data-on-chain-list] [data-content-reveal] > ul:visible > li',
  );
}
function choose(label: string, option: string) {
  cy.get('[data-on-chain-list]')
    .find('[role="combobox"]:visible')
    .filter(
      (_, el) =>
        el
          .getAttribute('aria-labelledby')
          ?.split(' ')
          .some(
            (id) => el.ownerDocument.getElementById(id)?.textContent === label,
          ) ?? false,
    )
    .click();
  cy.get('[role="option"]:visible')
    .contains(new RegExp(`^${option}$`))
    .click();
}
const heading = () => cy.get('[data-action-frame="list"] h1:visible');
const searchBox = () =>
  cy.get('[data-on-chain-list] input[type="search"]:visible');
const configureList = (state: Record<string, unknown> = {}) =>
  cy.request(
    'POST',
    `${Cypress.expose('backendUrl')}/__action-list-fixture`,
    state,
  );

describe('Streaming governance action results (#704)', () => {
  beforeEach(stubListSession);
  afterEach(() => configureList());

  it('streams a localized heading and URL-selected controls before the server list resolves', () => {
    visit();
    configureList({ delay: 4000 });
    cy.window().then(async (win) => {
      const response = await win.fetch(
        '/de/cardano-governance-actions?q=Amaru&status=enacted',
        { headers: { Accept: 'text/html' } },
      );
      expect(response.status).to.equal(200);
      expect(response.headers.get('x-robots-tag')).to.equal('noindex, follow');
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let shell = '';
      try {
        while (
          !shell.includes('value="Amaru"') ||
          !shell.includes('role="combobox"')
        ) {
          const { value, done } = await reader.read();
          expect(done, 'search field arrived in the stream').to.equal(false);
          shell += decoder.decode(value, { stream: true });
        }
        expect(shell).to.contain('Governance-Aktionen');
        expect(shell).not.to.contain('Amaru browser acceptance action 1');
      } finally {
        await reader.cancel();
      }
    });
  });

  it('keeps focus and controls during delayed search and announces delayed pagination', () => {
    cy.viewport(1280, 1000);
    visit();
    visibleResults().should('have.length', 10);
    heading().as('listHeading', { type: 'static' });
    searchBox().as('searchBox', { type: 'static' });
    configureList({ delay: 1800 });
    searchBox().type('Amaru{enter}');
    cy.contains('[role="status"]', 'Loading governance actions…').should(
      'be.visible',
    );
    searchBox().should('have.focus').and('have.value', 'Amaru');
    cy.get('[data-on-chain-list] [role="combobox"]:visible').should(
      'have.length',
      3,
    );
    cy.location('search').should('equal', '?q=Amaru');
    cy.get('@searchBox').should('have.focus').and('have.value', 'Amaru');
    cy.contains('a', 'Next').click();
    cy.contains('[role="status"]', 'Loading page 2…').should('be.visible');
    cy.location('search').should('equal', '?q=Amaru&page=2');
    visibleResults().first().find('a').first().should('have.focus');
    cy.get('@listHeading')
      .should('be.visible')
      .and('have.text', 'Governance actions');
  });

  it('keeps the heading and filters when results are empty, stale or unavailable', () => {
    configureList({ empty: true });
    visit();
    cy.contains('h2', 'No governance actions yet').should('be.visible');
    configureList({ stale: true });
    choose('Status', 'Enacted');
    cy.get('[data-action-stale]').should('contain.text', 'Data may be stale');
    visibleResults().should('have.length', 10);
    configureList({ status: 503 });
    cy.contains('button', 'Check again').click();
    cy.contains(
      '[role="alert"]',
      'We could not load governance actions',
    ).should('be.visible');
    cy.get('[data-action-stale]').should('be.visible');
    visibleResults().should('have.length', 10);
    heading().should('have.text', 'Governance actions');
    searchBox().should('be.enabled');
    configureList();
    cy.contains('button', 'Check again').click();
    cy.get('[data-action-stale]').should('not.exist');
    cy.contains(
      '[role="alert"]',
      'We could not load governance actions',
    ).should('not.exist');
  });
});

function stubListSession() {
  cy.intercept('**/auth/session', { statusCode: 401, body: {} });
  cy.intercept('**/epochs/latest/parameters', { epoch: 670 });
  cy.intercept('**/misc/epochs/first', { no: 0, start_time: 1506203091 });
}

describe('Governance action detail navigation (#707)', () => {
  beforeEach(stubListSession);

  it('announces keyboard activation and requests one localized document', () => {
    cy.viewport(1280, 1000);
    visit('/de/cardano-governance-actions');
    visibleResults().first().find('a').first().as('actionLink');
    cy.get('@actionLink')
      .invoke('attr', 'href')
      .then((href) => {
        expect(href).to.match(/^\/de\/cardano-governance-actions\/gov_action1/);
        cy.intercept({ pathname: href }, (req) => {
          if (req.headers['sec-fetch-mode'] === 'navigate') {
            req.continue((res) => {
              res.setDelay(1500);
            });
          }
        }).as('actionNavigation');
      });
    cy.window().then((win) => {
      const status = win.document.querySelector('[data-action-detail-status]');
      expect(status, 'persistent live region').not.to.be.null;
      const observer = new win.MutationObserver(() => {
        if (status?.getAttribute('data-action-detail-status') !== 'pending')
          return;
        win.sessionStorage.setItem(
          'action-detail-pending-focus',
          String(
            win.document.activeElement?.matches('a[data-action-detail-link]'),
          ),
        );
        observer.disconnect();
      });
      observer.observe(status!, { attributes: true });
    });
    cy.get('@actionLink')
      .focus()
      .then(([link]) => {
        link.addEventListener(
          'click',
          () => {
            link.ownerDocument.defaultView?.sessionStorage.setItem(
              'action-detail-start',
              String(Date.now()),
            );
          },
          { once: true },
        );
      });
    cy.press(Cypress.Keyboard.Keys.ENTER);
    cy.location('pathname').should(
      'match',
      /^\/de\/cardano-governance-actions\/gov_action1/,
    );
    cy.get('h1:visible')
      .should('have.text', detailFixture.record.title)
      .then(([heading]) => {
        const started = Number(
          heading.ownerDocument.defaultView?.sessionStorage.getItem(
            'action-detail-start',
          ),
        );
        expect(started, 'recorded activation').to.be.greaterThan(0);
        cy.log(
          `Click-to-heading (with document delay): ${Date.now() - started} ms`,
        );
      });
    cy.get('@actionNavigation.all').should((requests) => {
      expect(requests).to.have.length(1);
      expect(requests[0].request.headers['sec-fetch-mode']).to.equal(
        'navigate',
      );
      expect(requests[0].request.headers).not.to.have.property('rsc');
      expect(requests[0].response?.headers['content-type']).to.match(
        /^text\/html/,
      );
      expect(requests[0].response?.statusCode).to.equal(200);
      expect(requests[0].response?.headers['x-robots-tag']).to.equal(
        'noindex, follow',
      );
    });
    cy.window().then((win) => {
      expect(
        win.sessionStorage.getItem('action-detail-pending-focus'),
      ).to.equal('true');
    });
    cy.go('back');
    cy.get('[data-action-detail-status]').should(
      'have.attr',
      'data-action-detail-status',
      'idle',
    );
  });
});

describe('On chain action list (#417)', () => {
  beforeEach(stubListSession);
  it('search/filter/page survive opening an action, Back and reload; clear preserves sort', () => {
    cy.viewport(1280, 1000);
    visit();
    cy.get(`input[type="search"][placeholder="${search}"]:visible`)
      .should('be.enabled')
      .focus();
    cy.focused().should('have.attr', 'type', 'search').type('Amaru');
    cy.location('search', { timeout: 10000 }).should('contain', 'q=Amaru');
    cy.get('[data-on-chain-list] input[type=search]:visible').should(
      'have.value',
      'Amaru',
    );
    choose('Status', 'Enacted');
    cy.location('search').should('contain', 'status=enacted');
    cy.contains('a', 'Next').click();
    cy.location('search').should('contain', 'page=2');
    visibleResults().first().find('a').first().click();
    cy.location('pathname').should('match', /\/gov_action1/);
    cy.go('back');
    cy.location('search')
      .should('contain', 'q=Amaru')
      .and('contain', 'status=enacted')
      .and('contain', 'page=2');
    cy.get('[data-on-chain-list] input[type="search"]:visible').should(
      'have.value',
      'Amaru',
    );
    cy.reload();
    cy.get('[data-on-chain-list][data-on-chain-hydrated=true]').should('exist');
    visibleResults().should('have.length', 10);
    choose('Sort by', 'Oldest first');
    cy.location('search')
      .should('contain', 'sort=oldest')
      .and('not.contain', 'page=');
    cy.contains('button', 'Clear filters').click();
    cy.location('search').should('equal', '?sort=oldest');
  });
  it('server-renders useful names, statuses, internal links and a real next-page anchor', () => {
    cy.request(path).then(({ body, headers }) => {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      expect(doc.body.textContent).to.contain(
        'Amaru browser acceptance action 1',
      );
      expect(doc.body.textContent).to.contain('Enacted');
      expect(
        doc.querySelector('a[href="/en/cardano-governance-actions?page=2"]'),
      ).not.to.equal(null);
      expect(headers['x-robots-tag']).to.equal(undefined);
      expect(
        doc.querySelector('meta[name="robots"]')?.getAttribute('content'),
      ).to.equal('index, follow');
    });
  });
  for (const width of [375, 768, 1024, 1280, 1536])
    for (const theme of ['light', 'dark'])
      it(`${width}px ${theme}: responsive results, keyboard menus, whole target and copy`, () => {
        cy.viewport(width, 1000);
        visit(path, theme);
        cy.get('html').invoke('attr', 'data-theme', theme);
        if (width >= 1024)
          cy.get('[data-on-chain-list] table').should('be.visible');
        else cy.get('[data-on-chain-list] table').should('not.be.visible');
        if (width === 768)
          cy.get('[data-on-chain-list] [data-content-reveal] > ul:visible')
            .should('have.css', 'grid-template-columns')
            .and('not.match', /^\d+(?:\.\d+)?px$/);
        visibleResults().should('have.length', 10);
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        for (const label of ['Type', 'Status', 'Sort by']) {
          cy.get('[data-on-chain-list] [role="combobox"]:visible')
            .filter(
              (_, el) =>
                el
                  .getAttribute('aria-labelledby')
                  ?.split(' ')
                  .some(
                    (id) =>
                      el.ownerDocument.getElementById(id)?.textContent ===
                      label,
                  ) ?? false,
            )
            .focus()
            .type('{downarrow}');
          cy.get('[role="listbox"]:visible').should('be.visible');
          cy.focused().trigger('keydown', { key: 'Escape' });
          cy.focused().should('have.attr', 'role', 'combobox');
        }
        cy.location('search').should('equal', '');
        cy.window().then((win) => {
          cy.wrap(cy.stub(win.navigator.clipboard, 'writeText').resolves()).as(
            'copyId',
          );
        });
        visibleResults()
          .first()
          .within(() => {
            cy.get('button').first().click();
            cy.get('[role="status"]').should(
              'have.text',
              'Governance action ID copied',
            );
          });
        cy.get('@copyId').should('have.been.calledOnce');
        cy.injectAxe();
        cy.checkA11y('[data-on-chain-list]');
        cy.scrollTo('top');
        cy.screenshot(`actions-${width}-${theme}`, { capture: 'fullPage' });
        visibleResults()
          .first()
          .find('a')
          .first()
          .invoke('attr', 'href')
          .then((href) => {
            // Copy feedback can wrap and expire; compute the target at action time.
            visibleResults().first().click('center');
            cy.location('pathname').should('equal', href);
          });
      });
  it('a direct filtered URL matches the hydrated controls and noindex canonical', () => {
    const query = '?q=Amaru&type=info&status=enacted&sort=oldest&page=2';
    cy.request(path + query).then(({ body, headers }) => {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      expect(headers['x-robots-tag']).to.equal('noindex, follow');
      expect(
        doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      ).to.equal(`https://www.1694.io${path}${query}`);
    });
    visit(path + query);
    cy.get('[data-on-chain-list] input[type="search"]:visible').should(
      'have.value',
      'Amaru',
    );
    cy.get('[data-on-chain-list]')
      .should('contain.text', 'Type: Info action')
      .and('contain.text', 'Status: Enacted');
    visibleResults().should('have.length', 3);
  });
});
