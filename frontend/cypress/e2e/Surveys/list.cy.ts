import 'cypress-axe';
const path = '/en/cardano-governance-surveys';
// The 1694.io read API, not the page: "/surveys?" never matches "-surveys?".
const api = /\/surveys\?/;
const tx = 'ab'.repeat(32);
const row = {
  tx_hash: tx,
  survey_index: 0,
  spec_version: 5,
  title: 'Dijkstra work-stream priorities',
  source: 'cip179',
  status: 'open',
  valid: true,
  final: false,
  eligible_roles: [0, 1, 3],
  end_epoch: 616,
  closes_at: null,
  question_count: 3,
  question_types: [3, 5, 6],
  answers_received: 1600,
  answers_counted: 1565,
  submission_mode: 0,
  linked_actions: [],
};
const first = {
  data: [
    row,
    {
      ...row,
      survey_index: 1,
      title:
        '<b>Should the treasury fund a second audit firm?</b> https://example.com',
      source: 'voting-center',
      eligible_roles: [0, 1, 2, 3, 4],
      linked_actions: [{ tx_hash: tx, index: 3, valid: true }],
    },
    { ...row, survey_index: 2, title: null },
  ],
  next_cursor: 'c2',
};
const second = {
  data: [{ ...row, survey_index: 3, title: 'Treasury reserve target' }],
  next_cursor: null,
};
function visit(url: string, theme = 'light') {
  cy.visit(url, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.get('[data-survey-list] input[type="search"]').should('be.visible');
}
function visibleRows() {
  return cy.get(
    '[data-survey-list] table:visible tbody > tr, [data-survey-list] ul:visible > li',
  );
}
function choose(label: string, option: string) {
  cy.get('[data-survey-list]')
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

describe('Surveys list (#670)', () => {
  beforeEach(() => {
    // The unfiltered page also reads GovTool polls, separately from CIP-179 rows.
    cy.intercept(
      { method: 'GET', pathname: '/surveys/govtool' },
      { data: [], next_cursor: null },
    );
    cy.intercept('**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('GET', '**/auth/governance/roles', [
      { role: 'drep', credential: 'drep1x' },
    ]);
  });

  // "Created by me" reads in the browser, so its rows can be stubbed here.
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark'])
      it(`${width}px ${theme}: rows, Show more, filters in the URL, no overflow`, () => {
        cy.intercept({ method: 'GET', url: api }, (req) =>
          req.reply(req.query.after === 'c2' ? second : first),
        ).as('surveys');
        cy.viewport(width, 1000);
        visit(`${path}?mine=1`, theme);
        cy.wait('@surveys');
        cy.get('nav[aria-label="Breadcrumb"]')
          .should('contain.text', 'Home')
          .and('contain.text', 'Surveys & Polls');
        cy.get('h1').should('have.text', 'CIP 0179 Surveys & Polls');
        if (width >= 1024)
          cy.get('[data-survey-list] table').should('be.visible');
        else cy.get('[data-survey-list] table').should('not.be.visible');
        visibleRows().should('have.length', 3);
        visibleRows()
          .eq(0)
          .should('contain.text', 'DReps, stake pools, stakeholders')
          .and('contain.text', '3 questions: ranking, points, rating')
          .and('contain.text', '1,565 answers counted');
        visibleRows()
          .eq(1)
          .find('a')
          .should('have.length', 1)
          .and('contain.text', '<b>Should the treasury');
        visibleRows()
          .eq(2)
          .contains('a', 'Untitled survey')
          .should('have.css', 'font-style', 'italic');
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.injectAxe();
        cy.checkA11y('[data-survey-list]');
        cy.screenshot(`surveys-${width}-${theme}`, { capture: 'fullPage' });
        cy.contains('button', 'Show more').click();
        visibleRows().should('have.length', 4);
        cy.contains('button', 'Show more').should('not.exist');
        cy.intercept(
          { method: 'GET', url: /\/surveys\?.*status=open/ },
          first,
        ).as('filtered');
        choose('Status', 'Open');
        cy.location('search')
          .should('contain', 'status=open')
          .and('contain', 'mine=1');
        cy.wait('@filtered').its('request.url').should('contain', 'mine=true');
        cy.contains('button', 'Clear filters').click();
        cy.location('search').should('equal', '');
      });

  it('a failed read says surveys cannot be read, never that there are none', () => {
    cy.intercept({ method: 'GET', url: api }, { statusCode: 503, body: {} }).as(
      'surveys',
    );
    cy.viewport(1280, 1000);
    visit(`${path}?mine=1`);
    cy.wait('@surveys');
    cy.get('[data-survey-list] [role="alert"]')
      .should('contain.text', 'Surveys cannot be read right now')
      .and('contain.text', 'the chain reader did not answer');
    cy.contains('No survey').should('not.exist');
    cy.intercept({ method: 'GET', url: api }, first).as('again');
    cy.contains('button', 'Try again').click();
    cy.wait('@again');
    visibleRows().should('have.length', 3);
  });

  it('the Proposals menu, the phone menu and the footer lead to Surveys', () => {
    cy.intercept({ method: 'GET', url: api }, first);
    cy.viewport(1280, 1000);
    cy.visit('/en');
    cy.contains('header button', 'Proposals').click();
    cy.get('header a:visible')
      .then((links) => [...links].map((link) => link.textContent?.trim()))
      .should('include.members', ['Off chain', 'On chain', 'Surveys & Polls']);
    cy.contains('header a', 'Surveys & Polls').click();
    cy.location('pathname').should('equal', path);
    cy.contains('header button', 'Proposals').should(
      'have.attr',
      'aria-current',
      'page',
    );
    cy.get('footer')
      .contains('a', 'Surveys & Polls')
      .should('have.attr', 'href', path);
    cy.viewport(375, 800);
    cy.visit('/en');
    cy.get('[data-mobile-menu-trigger]:visible').click();
    cy.get('[role="dialog"]').contains('button', 'Proposals').click();
    cy.get('[role="dialog"]')
      .contains('a', 'Surveys & Polls')
      .should('have.attr', 'href', path);
  });
});
