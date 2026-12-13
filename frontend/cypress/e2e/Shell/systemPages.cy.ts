const id = 'drep1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqua9udh';
const path = `/en/dreps/${id}`;
const headings: Record<string, string> = {
  en: 'Page not found',
  de: 'Seite nicht gefunden',
  vi: 'Không tìm thấy trang',
  sw: 'Ukurasa haujapatikana',
  ja: 'ページが見つかりません',
  zh: '未找到页面',
};

function shell() {
  cy.get('header').should('have.length', 1);
  cy.get('main').should('have.length', 1);
  cy.get('footer').should('have.length', 1);
  cy.get('main h1').should('have.length', 1);
}

describe('system pages', () => {
  beforeEach(() => {
    cy.request('POST', `${Cypress.expose('backendUrl')}/__profile-fixture`, {
      id,
      status: 200,
    });
    cy.intercept(`${Cypress.expose('backendUrl')}/**`, {
      statusCode: 404,
      body: {},
    });
  });

  for (const locale of Object.keys(headings)) {
    it(`returns HTTP 404 in the shell with ${locale} copy and recovery actions`, () => {
      const address = `/${locale}/no-such-system-page`;
      cy.request({ url: address, failOnStatusCode: false })
        .its('status')
        .should('eq', 404);
      cy.viewport(375, 812);
      cy.visit(address, { failOnStatusCode: false });
      shell();
      cy.get('main h1').should('have.text', headings[locale]);
      cy.get('[data-system-page="not-found"]').should('contain.text', address);
      cy.get('main a')
        .first()
        .should('have.attr', 'href', `/${locale}/dreps/list`);
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(
          doc.documentElement.clientWidth,
        ),
      );
    });
  }

  for (const theme of ['light', 'dark']) {
    it(`keeps the 640px measure at the 48px margin at 1536px in ${theme}`, () => {
      cy.viewport(1536, 900);
      cy.visit('/en/missing-system-page', {
        failOnStatusCode: false,
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, theme }),
          );
        },
      });
      cy.get('html').should('have.attr', 'data-theme', theme);
      cy.document().then((doc) => {
        doc.documentElement.style.scrollbarWidth = 'none';
      });
      cy.get('main h1').then(($h) =>
        expect($h[0].getBoundingClientRect().left).to.be.closeTo(48, 1),
      );
      cy.get('[data-system-page="not-found"] > div').then(($block) =>
        expect($block[0].getBoundingClientRect().width).to.be.at.most(640),
      );
      cy.get('main a').first().focus().should('have.focus');
      cy.screenshot(`system-not-found-1536-${theme}`);
    });
  }

  it('shows the full unknown ID, network and a prefilled searchable directory field', () => {
    cy.viewport(375, 812);
    cy.request('POST', `${Cypress.expose('backendUrl')}/__profile-fixture`, {
      id,
      status: 404,
    });
    cy.visit(path, { failOnStatusCode: false });
    cy.get('[data-system-page="unknown-drep"]', { timeout: 20000 }).should(
      'be.visible',
    );
    shell();
    cy.get('main').should('contain.text', id).and('contain.text', 'Preview');
    cy.get('input[type="search"]')
      .should('have.value', id)
      .clear()
      .type('Alice{enter}');
    cy.location('pathname', { timeout: 10000 }).should('eq', '/en/dreps/list');
    cy.location('search').should('include', 's=Alice');
  });

  it('keeps the shell and three aside cards while a profile loads at 1536px', () => {
    const api = Cypress.expose('backendUrl');
    cy.request('POST', `${api}/__profile-fixture`, { id, status: 503 });
    cy.fixture('drepresexample.json').then((sample) => {
      cy.intercept('GET', `${api}/dreps?*`, {
        ...sample,
        data: [{ ...sample.data[0], view: id, drep_hash_id: id }],
      });
    });
    cy.intercept('GET', `${api}/dreps/*/voter`, {
      statusCode: 404,
      body: {},
      delay: 120000,
    });
    cy.viewport(1536, 900);
    cy.visit('/en/dreps/list');
    cy.get(`main a[href="${path}/timeline"]:visible`).first().click();
    cy.get('[data-route-skeleton="profile"]', { timeout: 25000 })
      .should('be.visible')
      .find('[role="status"]')
      .should('contain.text', 'Loading');
    shell();
    cy.get('[data-route-skeleton="profile"] [data-loading-slot="aside"] > div')
      .should('have.length', 3)
      .first()
      .should('be.visible');
    cy.screenshot('system-loading-1536');
  });

  it('does not call a failed lookup unknown; retry recovers without clearing settings', () => {
    let failed = true;
    cy.intercept(
      'GET',
      `${Cypress.expose('backendUrl')}/dreps/*/voter`,
      (request) =>
        request.reply({
          statusCode: failed ? 503 : 404,
          body: { message: 'SECRET upstream stack trace' },
        }),
    );
    cy.request('POST', `${Cypress.expose('backendUrl')}/__profile-fixture`, {
      id,
      status: 503,
    });
    cy.visit(path, {
      failOnStatusCode: false,
      onBeforeLoad(win) {
        win.localStorage.setItem('system-test-setting', 'preserved');
      },
    });
    cy.get('[data-system-page="error"]', { timeout: 20000 })
      .should('contain.text', 'Your wallet and settings are not affected.')
      .and('not.contain.text', 'SECRET');
    shell();
    cy.then(() => {
      failed = false;
    });
    cy.request('POST', `${Cypress.expose('backendUrl')}/__profile-fixture`, {
      id,
      status: 404,
    });
    cy.contains('button', 'Try again').click();
    cy.get('[data-system-page="unknown-drep"]', { timeout: 20000 }).should(
      'be.visible',
    );
    cy.window().then((win) =>
      expect(win.localStorage.getItem('system-test-setting')).to.eq(
        'preserved',
      ),
    );
  });
});
