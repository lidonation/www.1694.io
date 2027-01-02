import 'cypress-axe';
import { motionSettled, wcagAaScan } from '../../support/axe';
import { headingViolations } from '../../support/headingHierarchy';
import {
  setThemePreference,
  stubAccountReads,
  stubDRepSession,
} from '../../support/accountFixtures';
import work from '../../fixtures/entity-body-of-work.json';

const page = '/en/cardano-treasury-funded-entities/kijani-labs/body-of-work';
const row = '[data-work-row]';

describe('body of work tab (#891)', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/entities/kijani-labs/body-of-work', { body: work });
  });

  for (const width of [390, 899, 900, 1440])
    for (const theme of ['light', 'dark'] as const)
      it(`${width} px, ${theme}: no overflow, no accessibility violation`, () => {
        cy.viewport(width, 900);
        cy.visit(page, {
          onBeforeLoad: (win) => setThemePreference(win, theme),
        });
        cy.get(row).should('have.length', 8);
        cy.document().then((doc) => {
          expect(headingViolations(doc.querySelector('main')!)).to.deep.equal(
            [],
          );
          expect(doc.documentElement.scrollWidth).to.be.at.most(width);
        });
        // One markup: table rows from 900 px, stacked blocks below.
        cy.get(row)
          .first()
          .should('have.css', 'display', width < 900 ? 'flex' : 'table-row');
        cy.get(`${row}:visible`).should('have.length', width < 768 ? 5 : 8);
        cy.injectAxe();
        motionSettled();
        cy.checkA11y('main', wcagAaScan);
      });

  it('shows the rest of the rows on a phone, and moves focus to the first', () => {
    cy.viewport(390, 900);
    cy.visit(page);
    cy.contains('button', 'Show all 8').click();
    cy.get(`${row}:visible`).should('have.length', 8);
    cy.focused().should('have.attr', 'data-row', '5');
  });

  for (const width of [390, 1440])
    it(`${width} px: the projects that use a repository open and close by keyboard`, () => {
      cy.viewport(width, 900);
      cy.visit(page);
      cy.contains('[data-work-reach] button', 'Used by at least 23').as('use');
      cy.get('@use').focus();
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.get('@use').should('have.attr', 'aria-expanded', 'true');
      cy.contains('a', 'mesh-works/pool-explorer').should('be.visible');
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
      cy.injectAxe();
      motionSettled();
      cy.checkA11y('main', wcagAaScan);
      cy.screenshot(`work-reach-${width}`, { capture: 'viewport' });
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.get('@use').should('have.attr', 'aria-expanded', 'false');
      cy.contains('a', 'mesh-works/pool-explorer').should('not.exist');
      cy.get('@use').should('have.focus');
    });

  it('filters by a source, and reads out a week from the keyboard', () => {
    cy.viewport(1440, 900);
    cy.visit(page);
    cy.contains('button', 'Amaru').click();
    cy.get(row).should('have.length', 1);
    cy.get('[data-work-section="work"] input[type="range"]')
      .focus()
      .type('{leftArrow}');
    cy.get('[data-work-reading]').should('contain', 'Week of 14 December 2026');
  });
});

describe('suggest work or report a wrong link (#892)', () => {
  const button = () => cy.contains('main button', 'Suggest work');
  const choose = (control: string, option: string) => {
    cy.contains('[role="dialog"] button[role="combobox"]', control).click();
    cy.contains('[role="option"]', option).click();
  };

  beforeEach(() => {
    stubAccountReads();
    stubDRepSession();
    cy.intercept('GET', '**/auth/oauth/providers*', []);
    cy.intercept('GET', '**/entity-review/queues', {
      statusCode: 404,
      body: {},
    });
    cy.intercept('GET', '**/donor-names/mine', []);
    cy.intercept('GET', '**/entities/kijani-labs/body-of-work', { body: work });
    cy.intercept('GET', '**/entities/kijani-labs/me', {
      state: 'manager',
      claimPending: false,
      claim: {
        id: '550e8400-e29b-41d4-a716-446655440000',
        state: 'approved',
        email: 'amina@kijanilabs.example',
        submittedAt: '2026-11-10T00:00:00+00:00',
        reviewStartedAt: '2026-11-11T00:00:00+00:00',
        decidedAt: '2026-11-14T00:00:00+00:00',
        reason: null,
      },
      managers: [
        {
          name: 'Amina Otieno',
          role: 'Operations lead',
          since: '2026-11-14T00:00:00+00:00',
          you: true,
        },
      ],
      claimWaitingSince: null,
      secondManager: null,
    }).as('me');
  });

  for (const width of [390, 1440])
    for (const theme of ['light', 'dark'] as const)
      it(`${width} px, ${theme}: a report fits, passes axe, and gives focus back`, () => {
        cy.viewport(width, 900);
        cy.visit(page, {
          onBeforeLoad: (win) => setThemePreference(win, theme),
        });
        cy.wait('@me');
        button().click();
        cy.contains('label', 'A link to an award is wrong').click();
        cy.contains(
          '[role="dialog"] button[role="combobox"]',
          'Wrong link',
        ).click();
        cy.get('[role="option"]').should('have.length.above', 1);
        cy.get('[role="listbox"]').then(([list]) => {
          const { left, right } = list.getBoundingClientRect();
          expect(left).to.be.at.least(0);
          expect(right).to.be.at.most(width);
        });
        cy.screenshot(`work-request-options-${width}-${theme}`, {
          capture: 'viewport',
        });
        cy.get('[role="option"]').eq(1).click();
        cy.contains('button', 'Send').click();
        cy.contains('Check the fields').should('be.visible');
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.injectAxe();
        motionSettled();
        cy.checkA11y('[role="dialog"]', wcagAaScan);
        cy.screenshot(`work-request-${width}-${theme}`, {
          capture: 'viewport',
        });
        cy.focused().type('{esc}');
        cy.get('[role="dialog"]').should('not.exist');
        button().should('have.focus');
      });

  it('sends a repository with its award, and says that a person checks it', () => {
    cy.intercept('POST', '**/entities/kijani-labs/tie-requests', {
      statusCode: 201,
      body: {
        id: '12345678-1234-4234-8234-123456789012',
        kind: 'suggest_work',
        submittedAt: '2026-12-30T10:00:00.000Z',
      },
    }).as('send');
    cy.viewport(1440, 900);
    cy.visit(page);
    cy.wait('@me');
    button().click();
    cy.get('input[name="address"]').type('https://github.com/kijani/new-tool');
    cy.get('input[name="evidenceUrl"]').type('https://example.test/report');
    choose('Award', work.awardsWithoutWork[0].title);
    cy.contains('button', 'Send').click();
    cy.wait('@send')
      .its('request.body')
      .should('deep.equal', {
        kind: 'suggest_work',
        work: {
          kind: 'github_repository',
          address: 'https://github.com/kijani/new-tool',
        },
        award: {
          source: work.awardsWithoutWork[0].source,
          id: work.awardsWithoutWork[0].id,
        },
        evidenceUrl: 'https://example.test/report',
      });
    cy.contains('[role="dialog"]', 'Request sent').should('be.visible');
  });
});
