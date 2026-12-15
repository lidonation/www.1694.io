import 'cypress-axe';
import { bech32 } from 'bech32';
import { timelineFiguresFixture } from '../../../src/tests/fixtures/timeline';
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
  cy.intercept('GET', `${api()}/dreps/*/rationale-rate`, {
    snapshotEpoch: 600,
    verified: 0,
    votes: 0,
  });
  cy.intercept('GET', `${api()}/analytics/dreps/*/voting-power*`, {
    statusCode: 503,
    body: {},
  });
  cy.intercept('GET', `${api()}/dreps/*/activity?*`, {
    items: [],
    nextCursor: null,
    prevCursor: null,
    relocated: false,
    count: 0,
    updatedGroups: [],
    headCursor: null,
  });
  cy.intercept('GET', `${api()}/dreps/*/activity/figures`, (request) => {
    const canonicalDrepId = new URL(request.url).pathname.split('/')[2];
    request.reply({ ...timelineFiguresFixture, canonicalDrepId });
  });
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
    metadata: {
      json_metadata: {
        body: {
          givenName: 'Ada Lovelace',
          objectives: 'Keep treasury decisions accountable to public goals.',
          references: [{ label: 'Website', uri: 'https://example.org/ada' }],
        },
      },
    },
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
    const next = query.get('after') === 'fixture-next';
    request.reply({
      currentEpoch: 600,
      data: [
        {
          stakeAddress: next
            ? bech32.encode(
                'stake_test',
                bech32.toWords(Uint8Array.from([0xe0, ...Array(28).fill(3)])),
              )
            : fixtureStake,
          votingPower: '12000000',
          delegationEpoch: 571,
        },
      ],
      stakeEpoch: 599,
      nextCursor: next ? null : 'fixture-next',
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

for (const width of [375, 768, 1280, 1536]) {
  it(`lays out the public profile at ${width}px`, () => {
    records();
    cy.viewport(width, 1000);
    cy.visit(directory);
    cy.get(`main a[href="${profile}/timeline"]`)
      .filter(':visible')
      .first()
      .click();
    cy.location('pathname').should('eq', `${profile}/timeline`);
    if (width < 768) {
      cy.contains('button', 'Section: Timeline').click();
      cy.contains('[role="menuitemradio"]', /^Profile$/).click();
    } else {
      cy.get('nav[data-profile-nav]')
        .contains('a', /^Profile$/)
        .click();
    }
    cy.get('[data-profile-frame]').should(($frame) => {
      const frame = $frame[0];
      const bounds = (selector: string) => {
        const element = frame.querySelector(selector);
        expect(element, selector).not.to.be.null;
        return element!.getBoundingClientRect();
      };
      const name = bounds('h1');
      const delegate = bounds('[data-profile-delegate]');
      const figures = bounds('dl');
      const nav = bounds('[data-profile-nav]');
      const statements = bounds('[data-profile-statements]');
      expect(
        frame.querySelector('[data-profile-statements]')?.textContent,
      ).to.include('Objectives');
      const cards = bounds('[data-profile-cards]');
      expect(figures.top).to.be.at.least(delegate.bottom);
      expect(nav.top).to.be.at.least(figures.bottom);
      expect(statements.top).to.be.at.least(nav.bottom);
      if (width >= 1280) {
        expect(delegate.left).to.be.greaterThan(name.left);
        expect(delegate.top).to.be.lessThan(name.bottom);
        expect(cards.left).to.be.greaterThan(statements.right);
      } else {
        expect(delegate.top).to.be.at.least(name.bottom);
        expect(cards.top).to.be.greaterThan(statements.bottom);
      }
      if (width === 1536) {
        expect(statements.width).to.be.at.most(656);
        const voting = bounds('[data-profile-cards] > :first-child');
        const treasury = bounds('[data-profile-cards] > :nth-child(2)');
        expect(treasury.left).to.be.greaterThan(voting.right);
      }
      expect(frame.ownerDocument.documentElement.scrollWidth).to.be.at.most(
        width,
      );
    });
  });
}

for (const width of [375, 1280, 1536]) {
  for (const theme of ['light', 'dark']) {
    it(`visitor → profile → Delegators → voter → Back at ${width}px in ${theme}`, () => {
      records();
      cy.viewport(width, 900);
      cy.visit(directory, {
        onBeforeLoad: (win) => setThemePreference(win, theme),
      });
      cy.get(`main a[href="${profile}/timeline"]`)
        .filter(':visible')
        .first()
        .click();
      cy.location('pathname').should('eq', `${profile}/timeline`);
      if (width < 768) {
        cy.contains('button', 'Section: Timeline').click();
        cy.contains('[role="menuitemradio"]', /^Profile$/).click();
      } else {
        cy.get('nav[data-profile-nav]')
          .contains('a', /^Profile$/)
          .click();
      }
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
      cy.contains('1 delegator shown').should('be.visible');
      if (width === 1536) {
        cy.get('table tbody tr')
          .first()
          .find('td')
          .eq(4)
          .should('be.visible')
          .and('contain.text', '571 · 29 epochs');
      } else {
        cy.get('section[aria-label="Delegators"]')
          .find('span, dd')
          .filter(':visible')
          .contains(/^29 epochs$/)
          .should('be.visible');
      }
      cy.contains('section[aria-label="Delegators"] button', 'Previous').should(
        'have.attr',
        'aria-disabled',
        'true',
      );
      cy.contains('section[aria-label="Delegators"] button', 'Next').click();
      cy.wait('@delegators')
        .its('request.url')
        .should('include', 'after=fixture-next');
      cy.contains('section[aria-label="Delegators"]', 'Page 2').should(
        'be.visible',
      );
      cy.contains('1 delegator shown').should('be.visible');
      cy.get(`main a[href="/en/voters/${fixtureStake}"]`).should('not.exist');
      cy.get('section[aria-label="Delegators"] a[href^="/en/voters/"]')
        .filter(':visible')
        .should('have.length', 1);
      cy.contains('section[aria-label="Delegators"] button', 'Next').should(
        'have.attr',
        'aria-disabled',
        'true',
      );
      cy.contains(
        'section[aria-label="Delegators"] button',
        'Previous',
      ).click();
      cy.contains('section[aria-label="Delegators"]', 'Page 1').should(
        'be.visible',
      );
      cy.get(`main a[href="/en/voters/${fixtureStake}"]`)
        .filter(':visible')
        .should('have.length', 1);
      cy.contains('section[aria-label="Delegators"] button', 'Next').click();
      cy.contains('section[aria-label="Delegators"]', 'Page 2').should(
        'be.visible',
      );
      cy.get('@delegators.all').should('have.length', 2);
      cy.contains(
        'section[aria-label="Delegators"] button',
        'Previous',
      ).click();
      cy.location('search').should('not.contain', 'page=');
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
      cy.contains('1 delegator shown').should('be.visible');
      cy.get(`main a[href="/en/voters/${fixtureStake}"]`)
        .filter(':visible')
        .should('be.visible');
      cy.contains('section[aria-label="Delegators"]', 'Page 1').should(
        'be.visible',
      );
      cy.location('search').should('not.contain', 'page=');
      cy.go('back');
      cy.location('pathname').should('eq', profile);
      cy.get('[data-profile-back]').click();
      cy.location('pathname').should('eq', '/en/dreps/list');
      cy.location('search').should('contain', 's=ada');
      cy.get(`main a[href="${profile}/timeline"]`)
        .filter(':visible')
        .first()
        .should('be.focused');
    });
  }
}
