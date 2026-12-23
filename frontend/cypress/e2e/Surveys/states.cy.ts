import 'cypress-axe';

const hash = 'a'.repeat(64);
const path = `/en/cardano-governance-surveys/${hash}`;

function interceptStakeholder() {
  const session = {
    role: 'stakeholder',
    credential: 'fixture-key',
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  };
  cy.intercept('**/auth/governance/session', session);
  cy.intercept('GET', '**/auth/governance/roles', [session]);
}

// Live totals, responses and answers saved for signing are passive; the pages
// under test work without them.
beforeEach(() => {
  for (const read of ['tally', 'response-records', 'answer-progress'])
    cy.intercept(`**/surveys/*/*/${read}*`, { statusCode: 503, body: {} });
});

describe('Public survey detail', () => {
  it('renders the survey on one page and opens the record from the keyboard', () => {
    cy.intercept('**/auth/governance/session', { statusCode: 401, body: {} });
    cy.viewport(375, 812);
    cy.visit(`${path}/0`);
    cy.contains('h1', 'Preview fixture').should('be.visible');
    cy.contains('h3', '1. Should we continue?').should('be.visible');
    cy.contains('dt', 'Recorded in').should('not.be.visible');
    // Cypress does not count a summary as focusable, though the browser does.
    cy.get<HTMLElement>('#survey-record > summary').then(([summary]) =>
      summary.focus(),
    );
    cy.focused().should('contain.text', 'On-chain record');
    cy.press(Cypress.Keyboard.Keys.ENTER);
    cy.contains('dt', 'Recorded in').should('be.visible');
    cy.contains('summary', 'Question methods').click();
    cy.contains('urn:cardano:poll-method:single-choice:v2').should(
      'be.visible',
    );
  });

  it('shows numbered content when the hash fails and no cached header on a 503', () => {
    cy.visit(`${path}/1`);
    cy.contains('does not match the hash recorded on chain').should(
      'be.visible',
    );
    cy.contains('em', 'Question 1').should('be.visible');
    cy.contains('em', 'Option 2').should('be.visible');
    cy.visit(`${path}/2`);
    cy.contains('h1', 'Survey unavailable').should('be.visible');
    cy.contains('Preview fixture').should('not.exist');
    cy.contains('h2', 'On-chain record').should('not.exist');
  });

  it('ranks with keyboard buttons on mobile and keeps focus with the moved option', () => {
    interceptStakeholder();
    cy.viewport(375, 812);
    cy.visit(`${path}/3`);
    function press(name: string) {
      cy.get(`button[aria-label="${name}"]`).focus();
      cy.press(Cypress.Keyboard.Keys.SPACE);
    }
    cy.contains('button', 'Answer this survey').click();
    cy.focused().should('have.text', 'Questions');
    press('Add First');
    cy.focused().should('have.attr', 'aria-label', 'Remove First');
    press('Add Second');
    press('Move up Second');
    cy.focused().should('have.attr', 'aria-label', 'Remove Second');
    cy.contains('[role="status"]', 'Second is ranked 1.');
    press('Move down Second');
    cy.contains('[role="status"]', 'Second is ranked 2.');
    press('Remove Second');
    cy.focused().should('have.attr', 'aria-label', 'Add Second');
    cy.contains('button', 'Review').focus();
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.focused().should('have.text', 'Your answers are ready for review');
    cy.get('[role="dialog"]').within(() => {
      cy.contains('h3', '1. Rank the options').should('be.visible');
      cy.contains('ol li', 'First').should('be.visible');
      cy.contains('fixture-key').should('be.visible');
    });
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.get('[role="dialog"]').should('not.exist');
    cy.focused().should('have.text', 'Review');
    cy.get('button[aria-label="Remove First"]').should('be.visible');
  });
});

const localized = [
  {
    locale: 'ja',
    list: 'CIP 0179 アンケートと投票',
    detail: '回答者',
    answer: 'このアンケートに回答',
    review: '確認する',
    create: 'アンケートを作成',
    bytes: '3バイト',
  },
  {
    locale: 'sw',
    list: 'CIP 0179: Tafiti na Kura',
    detail: 'Waliojibu',
    answer: 'Jibu utafiti huu',
    review: 'Kagua',
    create: 'Unda utafiti',
    bytes: 'Baiti 3',
  },
] as const;

for (const copy of localized) {
  it(`${copy.locale}: list, detail, answer and builder at 375px`, () => {
    const base = `/${copy.locale}/cardano-governance-surveys`;
    interceptStakeholder();
    cy.intercept('GET', /\/surveys\?/, {
      data: [
        {
          tx_hash: hash,
          survey_index: 3,
          spec_version: 5,
          title: 'Preview fixture',
          source: 'cip179',
          status: 'open',
          valid: true,
          final: false,
          eligible_roles: [3],
          end_epoch: 614,
          closes_at: null,
          question_count: 1,
          question_types: [3],
          answers_received: 0,
          answers_counted: 0,
          submission_mode: 0,
          linked_actions: [],
        },
      ],
      next_cursor: null,
    }).as('surveys');
    cy.viewport(375, 812);
    const fits = () =>
      cy.document().should((doc) => {
        expect(doc.documentElement.scrollWidth).to.be.at.most(375);
      });
    cy.visit(`${base}?mine=1`);
    cy.wait('@surveys');
    cy.get('html').should('have.attr', 'lang', copy.locale);
    cy.get('h1').should('have.text', copy.list);
    cy.contains('[data-survey-list] ul > li a', 'Preview fixture')
      .should('be.visible')
      .find('[translate="no"]')
      .should('have.text', 'Preview fixture')
      .and('not.have.attr', 'lang');
    fits();

    cy.visit(`${base}/${hash}/3`);
    cy.get('h1')
      .should('have.text', 'Preview fixture')
      .and('not.have.attr', 'lang');
    cy.contains('h2', copy.detail).should('be.visible');
    cy.contains('button', copy.answer).click();
    cy.contains('h3', 'Rank the options')
      .should('be.visible')
      .and('not.have.attr', 'lang');
    cy.contains('button', copy.review).should('be.visible');
    fits();

    cy.visit(`${base}/new`);
    cy.get('h1').should('have.text', copy.create);
    cy.get('input[name="title"]').type('界');
    cy.contains(copy.bytes).should('be.visible');
    fits();
  });
}
