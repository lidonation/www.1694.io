import { impactPage } from '../../src/tests/fixtures/impact';
import { votesPage } from '../../src/tests/fixtures/votes';
import {
  TIMELINE_TEST_ID,
  timelineFixturePage,
  timelineFiguresFixture,
} from '../../src/tests/fixtures/timeline';
import { fixtureStake, setThemePreference } from '../support/accountFixtures';
const profile = `/en/dreps/${TIMELINE_TEST_ID}`;
const metrics = {
  totalRegisteredDReps: 100,
  totalActiveDReps: 90,
  totalLiveStake: 1000,
  totalVotingPower: 700,
  totalRegisteredStakeAddresses: 1000,
  votingPower: {
    delegatedToDReps: 700,
    alwaysAbstain: 200,
    alwaysNoConfidence: 100,
    total: 1000,
  },
  epoch: 594,
  chainEpoch: 594,
  updatedAt: new Date().toISOString(),
};
function stub() {
  cy.intercept('GET', '**/api/voters/*/governance-actions*', impactPage());
  cy.intercept({ method: 'GET', pathname: '**/api/misc/metrics' }, metrics);
  cy.intercept('GET', '**/api/dreps/vote-rationale*', {
    body: { comment: 'Because public accountability matters. '.repeat(30) },
  });
  cy.intercept('GET', '**/api/dreps/*/voter', {
    view: TIMELINE_TEST_ID,
    type: 'drep',
    active: true,
    retired: false,
    drep_name: 'Ada Lovelace',
    voting_power: '1000',
    live_stake: '1100',
    metadata: {
      json_metadata: {
        body: {
          givenName: 'Ada Lovelace',
          objectives: 'A bounded statement. '.repeat(20),
          references: [{ label: 'Website', uri: 'https://example.org' }],
        },
      },
    },
  });
  cy.intercept('GET', '**/api/dreps?*', {
    data: [
      {
        view: TIMELINE_TEST_ID,
        type: 'drep',
        active: true,
        given_name: 'Ada Lovelace',
        voting_power: 447,
        live_stake: 500,
      },
      {
        view: 'drep_always_abstain',
        type: 'voting_option',
        voting_power: 200,
        live_stake: 200,
      },
    ],
    currentPage: 1,
    totalPages: 1,
    totalItems: 2,
  });
  cy.intercept('GET', '**/api/dreps/*/delegators?*', {
    currentEpoch: 594,
    data: [
      {
        stakeAddress: fixtureStake,
        votingPower: '31.9',
        delegationEpoch: 571,
        delegationTime: '2026-03-14T12:00:00Z',
      },
    ],
    currentPage: 1,
    itemsPerPage: 24,
    totalPages: 1,
    totalItems: 1,
  });
  cy.intercept('GET', '**/api/dreps/*/gov-actions-votes?*', votesPage());
  cy.intercept(
    'GET',
    '**/api/dreps/*/activity/figures*',
    timelineFiguresFixture,
  );
  cy.intercept('GET', '**/api/dreps/*/activity*', timelineFixturePage());
  cy.intercept('GET', `**/api/voters/${fixtureStake}`, {
    address: fixtureStake,
    stake_address: fixtureStake,
    total_stake: 31900000,
    drep_id: TIMELINE_TEST_ID,
    isDelegated: true,
    history_available: true,
    current_delegation: {
      kind: 'drep',
      drep_id: TIMELINE_TEST_ID,
      source: 'blockfrost',
    },
    delegationHistory: [
      {
        event_id: '1',
        drep_id: TIMELINE_TEST_ID,
        drep_name: 'Ada Lovelace',
        is_current: true,
        timestamp: '2026-03-14T12:00:00Z',
        delegation_epoch: 571,
        tx_hash: 'ab'.repeat(32),
      },
    ],
  });
}
function visit(path: string, width = 1536, theme = 'light') {
  cy.viewport(width, 900);
  cy.visit(path, {
    onBeforeLoad(win) {
      setThemePreference(win, theme);
    },
  });
  cy.get('html').should('have.attr', 'data-theme', theme);
}
function noOverflow() {
  cy.document().should((doc) =>
    expect(doc.documentElement.scrollWidth).to.be.at.most(
      doc.documentElement.clientWidth,
    ),
  );
}
function width(selector: string, expected: number) {
  cy.get(selector)
    .filter(':visible')
    .first()
    .should((el) =>
      expect(el[0].getBoundingClientRect().width).to.be.closeTo(expected, 2),
    );
}
beforeEach(stub);
for (const theme of ['light', 'dark']) {
  it(`keeps the shell boundary and Home/reader measures in ${theme}`, () => {
    visit('/en', 1535, theme);
    width('main > .shell-container', 1200);
    cy.viewport(1536, 900);
    cy.document().then((doc) =>
      width(
        'main > .shell-container',
        Math.min(1440, doc.documentElement.clientWidth - 96),
      ),
    );
    cy.get('main > .shell-container').then((el) =>
      width(
        '.home-lower-columns > section',
        (el[0].getBoundingClientRect().width * 2) / 3 - 8,
      ),
    );
    cy.get('main > .shell-container').then((el) =>
      width('.home-learning', el[0].getBoundingClientRect().width / 3 - 16),
    );
    cy.get('.footer-grid > *').each((el) =>
      expect(el[0].getBoundingClientRect().width).to.be.closeTo(
        el[0].parentElement!.getBoundingClientRect().width / 4,
        1,
      ),
    );
    cy.get('[data-home-activity] a').last().focus();
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should('have.class', 'home-learn-link');
    noOverflow();
    visit('/en/dreps', 1536, theme);
    cy.get('main h1').should('exist');
    noOverflow();
    visit('/en/dev/cip-reader', 1536, theme);
    width('.cip-body', 720);
    width('.cip-source', 296);
    cy.get('.cip-body').should((el) =>
      expect(el[0].getBoundingClientRect().left).to.be.closeTo(
        (el[0].ownerDocument.documentElement.clientWidth - 720) / 2,
        1,
      ),
    );
    noOverflow();
    for (const state of ['loading', 'error']) {
      visit(`/en/dev/cip-reader?state=${state}`, 1536, theme);
      cy.get('[data-cip-source]').should('not.exist');
      width('.cip-body', 720);
      noOverflow();
    }
  });
  it(`uses eight directory and six delegator columns in ${theme}`, () => {
    visit('/en/dreps/list', 1280, theme);
    cy.get('table thead th:visible').should('have.length', 6);
    cy.viewport(1536, 900);
    cy.get('table thead th:visible')
      .should('have.length', 8)
      .then((headers) =>
        expect(
          [...headers].map((h) => (h as HTMLElement).innerText.trim()),
        ).to.deep.eq([
          'DRep',
          'Status',
          'Voting power',
          'Share of power',
          'Live stake',
          'Change',
          'Delegators',
          'Votes',
        ]),
      );
    width('table thead th:first-child', 484);
    cy.contains('th', 'Share of power').find('button').should('not.exist');
    cy.contains('th', 'Change').find('button').should('not.exist');
    cy.get('table tbody tr').first().should('contain.text', '44.7%');
    cy.get('table tbody tr').eq(1).should('contain.text', '20.0%');
    noOverflow();
    visit(`${profile}/delegators`, 1536, theme);
    cy.get('table thead th:visible').should('have.length', 6);
    cy.get('table')
      .should('contain.text', '3.19%')
      .and('contain.text', '571 · 23 epochs');
    cy.contains('th', 'Share of voting power').click();
    cy.location('search').should('include', 'sort=power');
    noOverflow();
    cy.viewport(1280, 900);
    cy.get('table thead th:visible').should('have.length', 4);
  });
  it(`places profile cards in shortest columns and splits reference cards in ${theme}`, () => {
    visit('/en/dev/large-desktop', 1536, theme);
    width('[data-profile-statements]', 656);
    width('[data-profile-cards] > :first-child', 348);
    cy.get('[data-profile-cards][data-measured]')
      .should('exist')
      .then((el) => {
        const children = [...el[0].children];
        expect(children[2].getBoundingClientRect().left).to.eq(
          children[1].getBoundingClientRect().left,
        );
        expect(children[2].getBoundingClientRect().top).to.be.lessThan(
          children[0].getBoundingClientRect().bottom + 24,
        );
      });
    cy.get('[data-profile-statements] a').last().focus();
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should('contain.text', 'Voting fixture action');
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should('have.attr', 'href', 'https://example.org/');
    cy.contains('button', 'Toggle links fixture').click();
    cy.get('[data-profile-cards]').should((el) => {
      const children = [...el[0].children];
      expect(children[1].getBoundingClientRect().left).to.be.greaterThan(
        children[0].getBoundingClientRect().right,
      );
    });
    cy.get('[data-reference-tally]').should((el) =>
      expect(el[0].getBoundingClientRect().left).to.be.greaterThan(
        el[0]
          .parentElement!.querySelector('.reference-title')!
          .getBoundingClientRect().right,
      ),
    );
    cy.get('.reference-compact-layout')
      .first()
      .find('.reference-excerpt')
      .should('exist')
      .then((el) => {
        expect(getComputedStyle(el[0]).webkitLineClamp).to.eq('4');
        expect(el[0].getBoundingClientRect().left).to.be.greaterThan(
          el[0]
            .parentElement!.querySelector('.reference-title')!
            .getBoundingClientRect().right,
        );
      });
    cy.get('.reference-full-layout')
      .eq(1)
      .should((el) => expect(getComputedStyle(el[0]).display).to.eq('flex'));
    cy.get('.reference-compact-layout')
      .eq(1)
      .should((el) => expect(getComputedStyle(el[0]).display).to.eq('flex'));
    cy.get('.timeline-note-layout').should((el) => {
      expect(
        el[0].querySelector('.reference-title')!.getBoundingClientRect().top,
      ).to.be.lessThan(
        el[0].querySelector('.reference-left')!.getBoundingClientRect().top,
      );
    });
    cy.get('.timeline-note-excerpt').should((el) =>
      expect(getComputedStyle(el[0]).webkitLineClamp).to.eq('4'),
    );
    noOverflow();
    for (const [size, px] of [
      ['wallet', 480],
      ['preferences', 560],
      ['rationale', 560],
    ] as const) {
      cy.contains('button', `Open ${size}`).click();
      width('[role=dialog]', px);
      cy.get('[role=dialog]').find('button').first().click();
    }
    cy.screenshot(`large-desktop-${theme}`, { capture: 'fullPage' });
    cy.viewport(1280, 900);
    cy.get('.reference-full-layout')
      .first()
      .should((el) => expect(getComputedStyle(el[0]).display).to.eq('flex'));
    noOverflow();
  });
  it(`keeps the identity-and-figures frame on all five tabs in ${theme}`, () => {
    for (const tab of ['', '/timeline', '/votes', '/delegators', '/notes']) {
      visit(`${profile}${tab}`, 1536, theme);
      cy.get('[data-profile-frame] h1')
        .should('have.length', 1)
        .and('contain.text', 'Ada Lovelace');
      cy.get('[data-profile-delegate]').should('be.visible');
      cy.get('[data-profile-kind] > div > dl')
        .first()
        .should((el) =>
          expect(
            getComputedStyle(el[0]).gridTemplateColumns.split(' '),
          ).to.have.length(4),
        );
      cy.get('[data-profile-nav]').should('exist');
      noOverflow();
    }
  });
  it(`uses exact voter and activity columns in ${theme}`, () => {
    visit(`/en/voters/${fixtureStake}`, 1536, theme);
    cy.get('main > .shell-container').then((el) =>
      width(
        'section[aria-labelledby=voter-target]',
        el[0].getBoundingClientRect().width / 3 - 16,
      ),
    );
    noOverflow();
    visit(`${profile}/votes`, 1536, theme);
    width('aside[aria-label="Voting record"]', 300);
    cy.get('main > .shell-container').then((el) =>
      width('[data-votes-results]', el[0].getBoundingClientRect().width - 348),
    );
    noOverflow();
    cy.get('[data-votes-filters]').then((main) =>
      cy
        .get('aside[aria-label="Voting record"]')
        .should((side) =>
          expect(
            main[0].compareDocumentPosition(side[0]) &
              Node.DOCUMENT_POSITION_FOLLOWING,
          ).to.be.greaterThan(0),
        ),
    );
    visit(`/en/voters/${fixtureStake}/impact`, 1536, theme);
    width('.impact-side', 300);
    cy.get('.impact-layout').then((el) =>
      width('.impact-main', el[0].getBoundingClientRect().width - 348),
    );
    cy.get('.impact-votes [data-reference-tally]').should('exist');
    noOverflow();
    visit(`${profile}/timeline`, 1536, theme);
    width('aside', 300);
    cy.scrollTo(0, 1000);
    cy.get('aside').should((el) =>
      expect(el[0].getBoundingClientRect().top).to.be.closeTo(24, 2),
    );
    noOverflow();
  });
}
