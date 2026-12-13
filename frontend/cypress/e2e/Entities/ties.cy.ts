import 'cypress-axe';
import { wcagAaScan } from '../../support/axe';
import {
  setThemePreference,
  fixtureStake,
  stubAccountReads,
} from '../../support/accountFixtures';
import { canonicalGovernanceActionId } from '../../../src/lib/governanceActionId';
const api = Cypress.expose('backendUrl');
const id = '12345678-1234-4234-8234-123456789012';
const actionId = canonicalGovernanceActionId('a'.repeat(64) + '#1')!;
const item = {
  id,
  submittedAt: '2026-12-04T10:00:00Z',
  entity: {
    id: 'ent_kijani',
    slug: 'kijani-labs',
    name: 'Kijani Labs',
    kind: 'company',
    initials: 'KL',
    logo: null,
    managers: 1,
    domain: null,
  },
  action: {
    ref: 'a'.repeat(64) + '#1',
    id: actionId,
    title: 'Swahili training',
    kind: 'Info action',
    submittedAt: '2026-08-12T10:00:00Z',
    authors: ['Mwangaza Guild'],
    tiedEntities: [],
  },
  statement: 'We wrote this with Mwangaza Guild.',
  evidenceUrl: 'https://example.test/proof',
  chain: { returnAddress: 'stake_test1return', linkInForce: true },
};
function session() {
  cy.intercept('GET', `${api}/entity-review/queues`, {
    statusCode: 404,
    body: {},
  });
  cy.intercept('GET', `${api}/donor-names/mine`, { statusCode: 404, body: {} });
  stubAccountReads();
  cy.intercept('GET', '**/auth/oauth/providers*', []);
  cy.intercept('GET', `${api}/auth/session`, {
    stakeKey: fixtureStake,
    loginMethod: 'cardano_signer',
    expiresAt: '2099-01-01T00:00:00.000Z',
  });
  cy.intercept('GET', `${api}/dreps/*/profile-data`, { isDrep: false });
}
function reviewer() {
  cy.intercept('GET', `${api}/entity-review/queues`, {
    claims: 0,
    disputes: 0,
    changes: 0,
    plutus: 0,
    ties: 1,
    total: 1,
  });
  cy.intercept('GET', `${api}/entity-review/ties`, [item]).as('tieRows');
  cy.intercept('GET', `${api}/entity-review/ties/${id}`, item);
}
describe('action tie requests (#619)', () => {
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark'])
      it(`${width}px ${theme}: private queue, reason, retained failure and saved decision`, () => {
        cy.viewport(width, 900);
        session();
        reviewer();
        let fail = true;
        cy.intercept(
          'POST',
          `${api}/entity-review/ties/${id}/decision`,
          (req) => {
            if (fail) req.reply({ statusCode: 503, body: {} });
            else req.reply({ body: { decided: true } });
          },
        ).as('decision');
        cy.visit('/en/review/ties', {
          onBeforeLoad: (win) => setThemePreference(win, theme),
        });
        cy.wait('@tieRows', { requestTimeout: 15000 });
        cy.contains('main h1', 'Ties').should('be.visible');
        cy.get(`main a[href$="/ties/${id}"]`)
          .filter(':visible')
          .first()
          .click();
        cy.contains('main h1', 'Tie an action: Kijani Labs').should(
          'be.visible',
        );
        cy.get('head meta[name="robots"]')
          .should('have.attr', 'content')
          .and('contain', 'noindex');
        cy.contains('label', 'Refuse').click();
        cy.contains('button', 'Save decision').click();
        cy.contains('[role="alert"]', 'Write a reason first').should(
          'be.visible',
        );
        cy.contains('a', 'Go to the field').click();
        cy.get('textarea')
          .should('have.focus')
          .type('The authors say otherwise.');
        cy.get('[data-review-writes]')
          .should('contain.text', 'Nothing. A refusal is never public.')
          .and('contain.text', 'The authors say otherwise.');
        cy.contains('button', 'Save decision').click();
        cy.wait('@decision');
        cy.contains('Your decision was not saved').should('be.visible');
        cy.get('textarea').should('have.value', 'The authors say otherwise.');
        cy.injectAxe();
        cy.checkA11y('main', wcagAaScan);
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.then(() => {
          fail = false;
        });
        cy.contains('button', 'Save decision').click();
        cy.wait('@decision').its('request.body').should('deep.equal', {
          decision: 'refuse',
          reason: 'The authors say otherwise.',
        });
        cy.contains('Action refused').should('be.visible');
        cy.get('[data-review-panel]')
          .should('contain.text', 'Decision')
          .and('not.contain.text', 'Save decision');
        cy.screenshot(`619-review-${width}-${theme}`, { capture: 'fullPage' });
      });
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark'])
      it(`manager ${width}px ${theme}: unlisted action opens the private dialog, validates HTTPS and retains a pending request`, () => {
        cy.viewport(width, 900);
        session();
        let pending = false;
        cy.intercept('GET', `${api}/entities/kijani-labs/me`, {
          state: 'manager',
          claimPending: false,
          claim: {
            id,
            state: 'approved',
            email: 'manager@example.test',
            submittedAt: '2026-12-01T00:00:00Z',
            reviewStartedAt: '2026-12-02T00:00:00Z',
            decidedAt: '2026-12-03T00:00:00Z',
            reason: null,
          },
          managers: [
            {
              name: 'Amina',
              role: 'Lead',
              since: '2026-12-03T00:00:00Z',
              you: true,
            },
          ],
          claimWaitingSince: null,
          secondManager: null,
        });
        cy.intercept('GET', `${api}/entities/kijani-labs/wallet-links`, []).as(
          'walletLinks',
        );
        cy.intercept(
          'GET',
          `${api}/entities/kijani-labs/wallet-links/actions`,
          [],
        );
        const receipt = {
          id,
          submittedAt: item.submittedAt,
          action: {
            ref: item.action.ref,
            id: actionId,
            title: item.action.title,
          },
        };
        cy.intercept('GET', `${api}/entities/kijani-labs/tie-requests`, (req) =>
          req.reply(pending ? [receipt] : []),
        );
        cy.intercept(
          'POST',
          `${api}/entities/kijani-labs/tie-requests`,
          (req) => {
            pending = true;
            req.reply(receipt);
          },
        ).as('send');
        cy.visit('/en/cardano-treasury-funded-entities/kijani-labs/wallets', {
          onBeforeLoad: (win) => setThemePreference(win, theme),
        });
        // Wait for the private data, not merely the server-rendered heading.
        cy.wait('@walletLinks', { requestTimeout: 15000 });
        cy.contains('button', 'Link a wallet').click();
        cy.contains('button', 'An action that is not listed').click();
        cy.contains('[role="dialog"] h2', 'Ask us to tie an action').should(
          'be.visible',
        );
        cy.get('[name="actionId"]').type(
          `https://1694.io/en/cardano-governance-actions/${actionId}`,
        );
        cy.get('[name="statement"]').type('We wrote it.');
        cy.get('[name="evidenceUrl"]').type('http://example.test');
        cy.contains('button', 'Send').click();
        cy.contains(
          'Use an https:// address without a username or password.',
        ).should('be.visible');
        cy.get('[name="evidenceUrl"]').clear().type('https://example.test');
        cy.injectAxe();
        cy.checkA11y('[role="dialog"]', wcagAaScan);
        cy.screenshot(`619-manager-dialog-${width}-${theme}`, {
          capture: 'viewport',
        });
        cy.contains('button', 'Send').click();
        cy.wait('@send').its('request.body').should('deep.equal', {
          actionId,
          statement: 'We wrote it.',
          evidenceUrl: 'https://example.test',
        });
        cy.contains('Request sent').should('be.visible');
        cy.contains('button', 'Done').click();
        cy.contains('h3', 'Requests to tie an action').should('be.visible');
        cy.contains('button', 'Link a wallet').should('have.focus');
      });
});
