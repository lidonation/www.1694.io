import 'cypress-axe';
import {
  fixtureStake,
  setThemePreference,
} from '../../support/accountFixtures';
import { emptyDRepVotes } from '../../support/profileStubs';

const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const profile = `/en/dreps/${id}`;
const directory = '/en/dreps/list?s=ada';
const api = () => Cypress.expose('backendUrl') as string;

// Synthetic records prove navigation contracts, never live-chain figures.
// Every client read is stubbed here, so the journey also runs in the CI
// browser job, whose fixture API serves only bare voter records.
function records() {
  cy.intercept('GET', `${api()}/dreps/*/metadata`, {
    body: { givenName: 'Ada Lovelace' },
  });
  cy.intercept('GET', `${api()}/dreps/*/gov-actions-votes?*`, emptyDRepVotes);
  cy.intercept('GET', `${api()}/dreps?*`, {
    data: [
      { view: id, given_name: 'Ada Lovelace', active: true, type: 'drep' },
    ],
    currentPage: 1,
    totalPages: 1,
    totalItems: 1,
  });
  cy.intercept('GET', `${api()}/dreps/*/voter`, {
    view: id,
    type: 'drep',
    active: true,
    retired: false,
    drep_name: 'Ada Lovelace',
    metadata: { json_metadata: { body: { givenName: 'Ada Lovelace' } } },
  });
  cy.intercept('GET', `${api()}/dreps/*/governance-participation`, {
    participation: 0,
    total_actions: 0,
    non_participation: 0,
    rate: null,
    reason: 'no_eligible_actions',
    window: { kind: 'since_registration', registration_epoch: 571 },
  });
  cy.intercept('GET', `${api()}/dreps/*/delegators?*`, (request) => {
    const query = new URL(request.url).searchParams;
    const page = Number(query.get('page'));
    request.reply({
      currentEpoch: 600,
      data: [
        { stakeAddress: fixtureStake, votingPower: '12', delegationEpoch: 571 },
      ],
      currentPage: page,
      itemsPerPage: 24,
      totalPages: 42,
      totalItems: 1001,
    });
  }).as('delegators');
  cy.intercept('GET', `${api()}/voters/${fixtureStake}`, {
    address: fixtureStake,
    stake_address: fixtureStake,
    total_stake: 12000000,
    drep_id: id,
    isDelegated: true,
    history_available: true,
    current_delegation: { kind: 'drep', drep_id: id, source: 'blockfrost' },
    delegationHistory: [
      {
        event_id: '1',
        drep_id: id,
        drep_name: 'Ada Lovelace',
        is_current: true,
        timestamp: '2026-03-14T12:00:00Z',
        delegation_epoch: 571,
        tx_hash: 'ab'.repeat(32),
      },
    ],
  }).as('voter');
}

for (const width of [375, 1280]) {
  for (const theme of ['light', 'dark']) {
    it(`visitor → profile → Delegators → voter → Back at ${width}px in ${theme}`, () => {
      records();
      cy.viewport(width, 900);
      cy.visit(directory, {
        onBeforeLoad: (win) => setThemePreference(win, theme),
      });
      cy.get(`main a[href="${profile}"]`).filter(':visible').first().click();
      cy.location('pathname').should('eq', profile);
      cy.get('[data-profile-frame]').should('be.visible');
      cy.get('html').should('have.attr', 'data-theme', theme);
      if (width < 768) {
        cy.contains('button', 'Section: Profile').focus();
        cy.contains('button', 'Section: Profile').type('{downArrow}');
        cy.contains('[role="menuitemradio"]', 'Delegators').click();
      } else {
        cy.get('nav[data-profile-nav]').contains('a', 'Delegators').click();
      }
      cy.location('pathname').should('eq', `${profile}/delegators`);
      cy.wait('@delegators');
      cy.contains('1,001 delegation records').should('be.visible');
      cy.get('section[aria-label="Delegators"]')
        .find('span, dd')
        .filter(':visible')
        .contains(/^29 epochs$/)
        .should('be.visible');
      cy.get('nav[aria-label="Pagination"]').contains('button', 'Next').click();
      cy.wait('@delegators').its('request.url').should('include', 'page=2');
      cy.location('search').should('contain', 'page=2');
      cy.get('section[aria-label="Delegators"] [role="status"]').should(
        'be.focused',
      );
      cy.get(`main a[href="/en/voters/${fixtureStake}"]`)
        .filter(':visible')
        .click();
      cy.wait('@voter');
      cy.location('pathname').should('eq', `/en/voters/${fixtureStake}`);
      cy.get('main h1').should('have.attr', 'aria-label', fixtureStake);
      cy.contains('Live stake').should('be.visible');
      cy.get(
        width < 768
          ? '#voter-history ~ ul li'
          : '#voter-history ~ div tbody tr',
      ).should('contain.text', 'Current');
      cy.injectAxe();
      cy.checkA11y('main');
      cy.document().should((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
      cy.go('back');
      cy.location('pathname').should('eq', `${profile}/delegators`);
      cy.location('search').should('contain', 'page=2');
      cy.contains('1,001 delegation records').should('be.visible');
      cy.go('back');
      cy.location('search').should('not.contain', 'page=2');
      cy.go('back');
      cy.location('pathname').should('eq', profile);
      cy.get('[data-profile-back]').click();
      cy.location('pathname').should('eq', '/en/dreps/list');
      cy.location('search').should('contain', 's=ada');
      cy.get(`main a[href="${profile}"]`)
        .filter(':visible')
        .first()
        .should('be.focused');
    });
  }
}
