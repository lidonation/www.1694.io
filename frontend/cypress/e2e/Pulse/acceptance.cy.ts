import 'cypress-axe';
import {
  PULSE_MOUNTED_LIMIT,
  PULSE_PAGE_SIZE,
} from '../../../src/components/pulse/types';
import {
  PULSE_FIXTURE_EPOCH,
  PULSE_FIXTURE_EPOCH_SIZE,
} from '../../../src/tests/fixtures/pulse';
import { setThemePreference } from '../../support/accountFixtures';
import { wcagAaScan } from '../../support/axe';
import {
  preparePulseFixture,
  pulseFixtureControl as control,
} from '../../support/pulseFixture';

// The first page plus twenty older loads.
const TWENTY_PAGES_DOWN = PULSE_PAGE_SIZE * 21;

const open = (query = '', theme = 'light') => {
  cy.visit('/en/cardano-governance-pulse' + query, {
    onBeforeLoad: (win) => setThemePreference(win, theme),
  });
  cy.get('[data-pulse-hydrated=true]').should('exist');
};

beforeEach(() => {
  preparePulseFixture();
  cy.viewport(1280, 900);
});

describe('Pulse build acceptance prerequisites (#553; not native/live approval)', () => {
  for (const theme of ['light', 'dark']) {
    for (const state of ['default', 'filtered', 'empty', 'failure']) {
      it(
        `${state}: whole-page axe in ${theme}`,
        { defaultCommandTimeout: 10000 },
        () => {
          if (state === 'failure') {
            control({ fail: 'older' });
            cy.intercept('GET', '**/misc/activity?*', {
              statusCode: 503,
              body: {},
            });
          }
          let query = '';
          if (state === 'empty') query = '?type=info_action&action=emptyaction';
          else if (state === 'filtered') query = '?type=info_action';
          open(query, theme);
          cy.get('html').should('have.attr', 'data-theme', theme);
          if (state === 'empty')
            cy.contains('No activity matches these filters').should(
              'be.visible',
            );
          else if (state === 'failure')
            cy.contains('Could not load activity').should('be.visible');
          else cy.get('[data-entry-id]').should('have.length.greaterThan', 0);
          cy.get('[data-pulse-figures] .pulse-figure-card').should(
            'have.length',
            3,
          );
          cy.contains(
            '[data-pulse-figures] h2',
            `Epoch ${PULSE_FIXTURE_EPOCH} so far`,
          ).should('exist');
          cy.document().then((doc) => doc.fonts.ready);
          cy.injectAxe();
          // Scan the painted resting state, not the finite live-number pulse or
          // feed reveal. Await real animation completion rather than a timed sleep.
          cy.document().then({ timeout: 10000 }, (doc) =>
            Promise.all(
              doc
                .getAnimations()
                .filter(
                  (animation) =>
                    animation.effect?.getComputedTiming().iterations !==
                    Infinity,
                )
                .map((animation) => animation.finished.catch(() => undefined)),
            ),
          );
          cy.checkA11y(undefined, wcagAaScan);
        },
      );
    }
  }

  it('restores released entries on the twenty-page return and retains named feeds and whole-epoch positions', () => {
    open();
    // Exercise explicit paging without the automatic sentinel competing for the page.
    cy.contains('button', 'Pause updates').click();
    cy.contains('button', 'Resume updates').should('be.visible');
    const load = () => {
      cy.get('[data-pulse-cursor]')
        .its('length')
        .then((count) => {
          if (count >= TWENTY_PAGES_DOWN) return;
          cy.contains('button', 'Load older events').click({
            scrollBehavior: 'center',
          });
          cy.get('[data-pulse-cursor]', { timeout: 15000 }).should(
            'have.length.greaterThan',
            count,
          );
          load();
        });
    };
    load();
    cy.get('[data-released-entry]').should('exist');
    cy.get('[data-entry-id]').should(
      'have.length.at.most',
      PULSE_MOUNTED_LIMIT,
    );
    cy.get('[data-pulse-cursor]').first().scrollIntoView();
    cy.get('[data-entry-id="note:0"]', { timeout: 10000 }).should('exist');
    cy.get('[data-entry-id="note:0"]')
      .should('have.attr', 'aria-posinset', '1')
      .and('have.attr', 'aria-setsize', String(PULSE_FIXTURE_EPOCH_SIZE));
    cy.get('[role=feed]').each(($feed) => {
      const id = $feed.attr('aria-labelledby');
      expect(id, 'epoch feed has a heading ID').to.be.a('string').and.not.empty;
      cy.get(`[id="${id}"]`).should('match', 'h3');
    });
    cy.get('[data-pulse-cursor]').then(($rows) => {
      const cursors = [...$rows].map((row) =>
        row.getAttribute('data-pulse-cursor'),
      );
      expect(new Set(cursors).size, 'unique row positions').to.eq(
        cursors.length,
      );
    });
  });

  it('holds entry insertion and automatic paging while paused, then resumes polling', () => {
    const responses: PromiseLike<unknown>[] = [];
    cy.clock(undefined, ['setInterval', 'clearInterval']);
    cy.intercept('GET', '**/misc/activity/head*', (request) => {
      responses.push(
        new Cypress.Promise((resolve) => request.on('after:response', resolve)),
      );
      request.continue();
    }).as('head');
    open();
    cy.contains('button', 'Pause updates').click();
    control({ live: 2 });
    cy.get('[data-pulse-cursor]')
      .its('length')
      .then((rows) => {
        cy.get('.pulse-edge').last().scrollIntoView();
        cy.tick(60000);
        // Settle any reads without requiring the known unwanted paused polling.
        cy.then(() => Cypress.Promise.all(responses));
        cy.window().then(
          (win) =>
            new Cypress.Promise((resolve) =>
              win.requestAnimationFrame(resolve),
            ),
        );
        cy.get('[data-pulse-cursor]').should('have.length', rows);
        cy.get('[data-entry-id="note:-1"]').should('not.exist');
      });
    cy.then(() => {
      const previousReads = responses.length;
      cy.contains('button', 'Resume updates').click();
      cy.tick(15000);
      cy.get('@head.all').should('have.length.greaterThan', previousReads);
    });
  });

  it('exposes Refresh after three failed head reads without removing the feed', () => {
    cy.clock(undefined, ['setInterval', 'clearInterval']);
    cy.intercept('GET', '**/misc/activity/head*').as('head');
    open();
    control({ fail: 'head' });
    for (let attempt = 0; attempt < 3; attempt++) {
      cy.tick(15000);
      cy.wait('@head').its('response.statusCode').should('eq', 503);
      // Let the response handler release its flight lock before advancing again.
      cy.window().then(
        (win) =>
          new Cypress.Promise((resolve) => win.requestAnimationFrame(resolve)),
      );
    }
    cy.contains('.pulse-bar', 'Live updates unavailable').should('be.visible');
    cy.contains('.pulse-bar button', 'Refresh').should('be.visible');
    cy.get('[data-entry-id="note:0"]').should('exist');
    control({ fail: '' });
    cy.contains('.pulse-bar button', 'Refresh').click();
    cy.wait('@head').its('response.statusCode').should('eq', 200);
    cy.contains('.pulse-bar', 'Live updates unavailable').should('not.exist');
  });
});
