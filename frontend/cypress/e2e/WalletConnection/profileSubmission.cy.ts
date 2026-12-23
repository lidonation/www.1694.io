import 'cypress-axe';
import {
  fixtureDRep,
  fixtureStake,
  setThemePreference,
  stubDRepSession,
} from '../../support/accountFixtures';
const capture = Cypress.expose('weblateCapture') === true;
const api = () => Cypress.expose('backendUrl');
const hash = 'a'.repeat(64);
const metadataHash = 'b'.repeat(64);
const result = '/en/dreps/workflow/profile/success';
const key = `profile-operation:1:0:${fixtureStake}:${fixtureDRep}`;
function visit(state: string | null, theme = 'light') {
  cy.visit(`${result}?hash=${'c'.repeat(64)}`, {
    onBeforeLoad(win) {
      setThemePreference(win, theme);
      win.localStorage.setItem(
        `account-draft:0:${fixtureStake}:drep_id_claim_data`,
        JSON.stringify(fixtureDRep),
      );
      win.localStorage.setItem(
        `profile-operation-selection:1:0:${fixtureStake}`,
        JSON.stringify(fixtureDRep),
      );
      if (state)
        win.localStorage.setItem(
          key,
          JSON.stringify({
            version: 1,
            id: 'browser-operation',
            network: 0,
            stakeAddress: fixtureStake,
            drepId: fixtureDRep,
            state,
            txHash: state === 'declined' ? undefined : hash,
            metadataHash,
            url: 'https://example.com/metadata.jsonld',
            draftSavedAt: 1,
            startedAt: Date.now(),
            updatedAt: Date.now(),
          }),
        );
      else win.localStorage.removeItem(key);
    },
  });
}
describe('Profile operation receipts', () => {
  beforeEach(() => {
    cy.intercept('GET', `${api()}/**`, []);
    stubDRepSession();
  });
  it('never trusts a hash query and offers rebuilding only before sending', () => {
    visit(null);
    cy.contains('No saved profile operation').should('be.visible');
    cy.contains('Profile updated').should('not.exist');
    visit('declined');
    cy.contains('h1', 'Nothing was submitted').should('be.visible');
    cy.contains('a', 'Try again')
      .should('have.attr', 'href')
      .and('include', '/step4');
    cy.contains('a', 'Back to editing').should('be.visible');
  });
  for (const width of capture ? [375, 1280, 1536] : [375, 768, 1280, 1536])
    for (const theme of capture ? ['light'] : ['light', 'dark']) {
      it(`reconciles one original hash without duplicates at ${width} ${theme}`, () => {
        cy.viewport(width, 1000);
        let confirmed = false;
        let indexed = false;
        cy.intercept('GET', `${api()}/misc/tx/${hash}/exists`, (req) =>
          req.reply({ body: confirmed, delay: 100 }),
        ).as('chain');
        cy.intercept('GET', `${api()}/misc/tx/${hash}/status`, (req) =>
          req.reply(
            confirmed
              ? {
                  state: 'on_chain',
                  block: {
                    hash: metadataHash,
                    height: 100,
                    time: 1_798_000_000,
                  },
                  confirmations: 1,
                }
              : { state: 'not_found' },
          ),
        ).as('status');
        cy.intercept('GET', `${api()}/dreps/*/voter`, (req) =>
          req.reply({
            drep_id: 1,
            type: 'drep',
            metadata: {
              hash: indexed ? metadataHash : 'old',
              json_metadata: { body: { givenName: 'Ada' } },
            },
          }),
        ).as('profile');
        visit('submitted', theme);
        // An update on its way is followed on its confirmation page.
        cy.location('pathname').should('equal', `/en/transactions/${hash}`);
        cy.contains('h1', 'Sending your profile update').should('be.visible');
        if (capture) cy.weblate('profile-submitted');
        cy.contains('a', 'Try again').should('not.exist');
        cy.reload();
        cy.contains('h1', 'Sending your profile update').should('be.visible');
        cy.then(() => {
          confirmed = true;
        });
        cy.contains('h1', 'Your profile update is on chain', {
          timeout: 15_000,
        }).should('be.visible');
        cy.wait('@chain');
        cy.wait('@profile');
        cy.visit(result);
        cy.contains(
          'h1',
          'Transaction confirmed. Profile details are still updating',
        ).should('be.visible');
        cy.contains('a', 'View transaction')
          .should('have.attr', 'href')
          .and('include', 'preview')
          .and('include', hash);
        cy.injectAxe();
        cy.checkA11y();
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.scrollTo('top');
        if (capture) cy.weblate('profile-confirmed-indexing');
        else
          cy.screenshot(`profile-operation-confirmed-${width}-${theme}`, {
            capture: 'viewport',
          });
        cy.then(() => {
          indexed = true;
        });
        cy.contains('button', 'Refresh').click();
        cy.contains('h1', /^Profile updated$/).should('be.visible');
        if (capture) cy.weblate('profile-updated');
        cy.get('[data-profile-operation]').should(
          'have.attr',
          'data-profile-operation',
          'published',
        );
      });
    }
});
