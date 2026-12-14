import 'cypress-axe';
import { wcagAaScan } from '../../support/axe';

const profile = '/en/cardano-treasury-funded-entities/kijani-labs';
const reference = 'dsp_12345678-1234-1234-1234-123456789abc';
// Streamed SSR may retain an inert copy; target the one visible control.
const explain = () =>
  cy.get('textarea[name="text"]').filter(':visible').should('have.length', 1);
const email = () =>
  cy.get('input[name="email"]').filter(':visible').should('have.length', 1);
const choose = () => cy.contains('label:visible', 'A detail is wrong').click();
const send = () => cy.contains('button:visible', 'Send dispute').click();
const fill = () => {
  choose();
  explain().type('Compare the public source.');
  email().type('person@example.org');
};
function noOverflow(width: number) {
  cy.document().then((doc) =>
    expect(doc.documentElement.scrollWidth).to.be.at.most(width),
  );
}

function publicProfileText() {
  return cy
    .get('[data-entity-state="found"]:visible')
    .should('have.length', 1)
    .then(([$profile]) => {
      const clone = $profile.cloneNode(true) as HTMLElement;
      // Responsive placement of these sections can change during hydration.
      const sections = [...clone.querySelectorAll('[data-entity-section]')]
        .map((section) => {
          const block = [
            section.getAttribute('data-entity-section'),
            section.textContent,
          ];
          section.remove();
          return block;
        })
        .sort(([a], [b]) => (a ?? '').localeCompare(b ?? ''));
      return { sections, other: clone.textContent };
    });
}

describe('raising an entity dispute (#513)', () => {
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: signed-out profile → form → reference → unchanged profile`, () => {
        cy.viewport(width, 900);
        cy.visit(profile, {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get('html').should('have.attr', 'data-theme', theme);
        publicProfileText().as('before');
        // Desktop hydration moves sources into the rail; click the final link.
        cy.get('[data-entity-section="dispute"]:visible')
          .should(($section) => {
            expect(Boolean($section[0].closest('[data-reading-rail]'))).to.eq(
              width >= 1024,
            );
          })
          .contains('a', 'Raise a dispute')
          .click();
        cy.location('pathname', { timeout: 10_000 }).should(
          'equal',
          `${profile}/dispute`,
        );
        cy.get('main h1:visible').should('have.text', 'Raise a dispute');
        cy.get('meta[name="robots"]')
          .should('have.attr', 'content')
          .and('contain', 'noindex');
        cy.get('main [role="radio"]').should('have.length', 5);
        noOverflow(width);
        cy.screenshot(`dispute-${width}-${theme}-form`, {
          capture: 'fullPage',
        });
        cy.injectAxe();
        cy.checkA11y('main', wcagAaScan);
        send();
        cy.get('[data-dispute-errors]').should('be.focused');
        explain().should('have.attr', 'aria-invalid', 'true');
        cy.checkA11y('main', wcagAaScan);
        cy.screenshot(`dispute-${width}-${theme}-errors`, {
          capture: 'fullPage',
        });
        cy.intercept('POST', '**/entities/kijani-labs/disputes', (request) => {
          expect(request.body).to.deep.equal({
            subject: 'wrong_detail',
            text: 'Compare the public source.',
            email: 'person@example.org',
            locale: 'en',
          });
          request.reply({ statusCode: 201, body: { reference }, delay: 500 });
        }).as('send');
        fill();
        send();
        cy.get('main button[aria-busy="true"]').should(
          'contain.text',
          'Sending',
        );
        cy.wait('@send');
        cy.get('main h1:visible')
          .should('have.text', 'Your dispute was sent')
          .and('be.focused');
        cy.contains(reference).should('be.visible');
        cy.checkA11y('main', wcagAaScan);
        noOverflow(width);
        cy.screenshot(`dispute-${width}-${theme}-sent`, {
          capture: 'viewport',
        });
        cy.contains('a', 'Back to the profile').click();
        cy.get('@before').then((before) => {
          publicProfileText().then((after) =>
            expect(after).to.deep.equal(before),
          );
        });
      });
    }
  it('failed and rate-limited sends keep inputs; the retry is explicit', () => {
    cy.visit(`${profile}/dispute?subject=other`);
    cy.contains('label:visible', 'Something else')
      .find('[role="radio"]')
      .should('have.attr', 'aria-checked', 'true');
    cy.intercept('POST', '**/entities/kijani-labs/disputes', {
      statusCode: 503,
      body: {},
    }).as('failed');
    fill();
    send();
    cy.wait('@failed');
    cy.contains('Could not send your dispute').should('be.visible');
    explain().should('have.value', 'Compare the public source.');
    email().should('have.value', 'person@example.org');
    cy.intercept('POST', '**/entities/kijani-labs/disputes', {
      statusCode: 429,
      headers: { 'Retry-After': '37' },
      body: { retryAfterSeconds: 37 },
    }).as('limited');
    send();
    cy.wait('@limited');
    cy.contains(/Try again in \d+ seconds/).should('be.visible');
    email().should('have.value', 'person@example.org');
    cy.injectAxe();
    cy.checkA11y('main', wcagAaScan);
  });
  it('503 recovery retains a preselected subject through the status page', () => {
    // The server fixture fails; only the browser retry recovers.
    cy.intercept('GET', '**/entities/broken', {
      fixture: 'entity-profile.json',
    }).as('recover');
    cy.visit(
      '/en/cardano-treasury-funded-entities/broken/dispute?subject=wrong_wallet',
      { failOnStatusCode: false },
    );
    cy.contains('button:visible', 'Try again').click();
    cy.wait('@recover');
    cy.get('main h1:visible').should('have.text', 'Raise a dispute');
    cy.contains('label:visible', 'A linked wallet should not be here')
      .find('[role="radio"]')
      .should('have.attr', 'aria-checked', 'true');
  });
  it('radio choices work with keyboard, and unknown/failed routes retain real HTTP statuses', () => {
    cy.visit(`${profile}/dispute`);
    // A checked option confirms hydration before browser-native navigation.
    cy.contains(
      'label:visible',
      'The profile is managed by the wrong people',
    ).click();
    cy.get('[role="radio"]')
      .first()
      .should('have.attr', 'aria-checked', 'true')
      .and('be.focused');
    cy.press(Cypress.Keyboard.Keys.DOWN);
    cy.contains('label:visible', 'A detail is wrong')
      .find('[role="radio"]')
      .should('have.attr', 'aria-checked', 'true');
    explain().focus().should('have.css', 'outline-style', 'solid');
    for (const method of ['GET', 'HEAD'])
      for (const [slug, status] of [
        ['nobody', 404],
        ['broken', 503],
      ] as const) {
        cy.request({
          method,
          url: `/en/cardano-treasury-funded-entities/${slug}/dispute`,
          failOnStatusCode: false,
        })
          .its('status')
          .should('equal', status);
      }
  });
});
