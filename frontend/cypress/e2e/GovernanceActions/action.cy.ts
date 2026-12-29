import { stubSignedOutProposalReads } from '../../support/proposalStubs';
import 'cypress-axe';
import './pageStates.cases';
import fixture from '../../fixtures/governance-action-route.json';
const list = '/en/cardano-governance-actions';
const path = `${list}/${fixture.record.id}`;
describe('governance action detail (#419)', () => {
  beforeEach(() => {
    cy.intercept('**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('**/auth/governance/session', { statusCode: 401, body: {} });
    cy.intercept('**/epochs/latest/parameters', { epoch: 670 });
    cy.intercept('**/misc/epochs/first', { no: 0, start_time: 1506203091 });
  });
  it('server-renders public identity, summary metadata, status and votes without a wallet or JavaScript', () => {
    cy.request(path).then(({ body }) => {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      expect(doc.querySelectorAll('main h1')).to.have.length(1);
      expect(doc.querySelector('main h1')?.closest('[hidden]')).to.equal(null);
      expect(doc.querySelector('main h1')?.textContent).to.equal(
        fixture.record.title,
      );
      expect(
        doc.querySelector('meta[name="description"]')?.getAttribute('content'),
      ).to.equal(fixture.record.anchor.abstract);
      expect(
        doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      ).to.contain(path);
      expect(doc.querySelector('[data-action-main]')?.textContent)
        .to.contain('Turnout by voting body')
        .and.contain('Not voted yet')
        .and.contain('4 epochs left');
      expect(doc.querySelector('[data-step="voting"]')?.textContent).to.contain(
        'Voting',
      );
      expect(doc.querySelector('[data-voting-body]')).not.to.equal(null);
      expect(
        doc.querySelector(
          '[data-voting-center-cta], [data-voting-center-notice]',
        ),
      ).to.equal(null);
    });
  });
  for (const width of [375, 768, 1024, 1280, 1536])
    for (const theme of ['light', 'dark'])
      it(`${width}px ${theme}: responsive frame, accessible steps, copies and breadcrumb return`, () => {
        cy.viewport(width, 1000);
        cy.visit(list);
        cy.get(`a[href="${path}"]`).filter(':visible').first().click();
        cy.location('pathname').should('equal', path);
        cy.get('html').invoke('attr', 'data-theme', theme);
        cy.get('[data-governance-action-detail]', { timeout: 15000 }).should(
          'have.attr',
          'data-action-interactive',
          'true',
        );
        cy.get('main h1').should('have.text', fixture.record.title);
        cy.get('[data-public-sentiment]')
          .should('contain', 'No survey is ready for this action yet.')
          .and('not.contain', 'Sentiment unavailable');
        cy.get('[data-step="voting"]').should(
          'have.attr',
          'aria-current',
          'step',
        );
        cy.get('[data-step="ratification"]').should(
          'have.attr',
          'data-state',
          'notReached',
        );
        // Side by side as an arrow bar when the card is wide enough (a
        // container query, so a narrow column at 1024px still stacks),
        // stacked top to bottom on a phone; always in lifecycle order.
        cy.get('[data-step]').then((steps) => {
          const positions = [...steps].map((step) =>
            step.getBoundingClientRect(),
          );
          const row =
            getComputedStyle(steps[0].parentElement!).display === 'grid';
          if (width < 768) expect(row).to.equal(false);
          const axis = row ? 'left' : 'top';
          if (row)
            expect(new Set(positions.map(({ top }) => top)).size).to.equal(1);
          else
            expect(new Set(positions.map(({ left }) => left)).size).to.equal(1);
          expect(positions.map((p) => p[axis])).to.deep.equal(
            positions.map((p) => p[axis]).sort((a, b) => a - b),
          );
        });
        cy.get('[data-step] button').should('not.exist');
        cy.get('[data-step="voting"]')
          .should('contain', '4 epochs left')
          .and('be.visible');
        cy.get('[data-step-note]').should(
          'contain',
          'Open until the end of epoch 673',
        );
        cy.get('[data-action-columns]').then((el) => {
          const cols = getComputedStyle(el[0]).gridTemplateColumns.split(' ');
          expect(cols.length).to.equal(width >= 1024 ? 2 : 1);
          if (width >= 1024)
            expect(cols[1]).to.equal(width >= 1536 ? '400px' : '360px');
        });
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.window().then((win) =>
          cy
            .wrap(cy.stub(win.navigator.clipboard, 'writeText').resolves())
            .as('copy'),
        );
        cy.contains('button', 'Copy link').click();
        cy.get('@copy').should(
          'have.been.calledWith',
          `https://www.1694.io${path}`,
        );
        cy.screenshot(`419-action-${width}-${theme}`, { capture: 'fullPage' });
        cy.injectAxe();
        cy.checkA11y('[data-governance-action-detail]');
        cy.get('main nav').filter(':visible').contains('a', 'On chain').click();
        cy.location('pathname').should('equal', list);
      });
  for (const width of [375, 1280])
    it(`${width}px: lists survey links, the selection and failed link reason`, () => {
      cy.viewport(width, 1000);
      const txn = 'a'.repeat(64);
      const action = { tx_hash: 'ab'.repeat(32), index: 0 };
      const base = {
        tx_hash: txn,
        spec_version: 5,
        valid: true,
        end_epoch: 673,
        eligible_roles: [0],
        submission_mode: 0,
        question_count: 2,
      };
      cy.intercept(
        {
          method: 'GET',
          pathname: '/surveys',
          query: { action: fixture.record.id },
        },
        {
          data: [
            {
              ...base,
              title: 'First survey',
              survey_index: 0,
              linked_actions: [{ ...action, valid: true }],
            },
            {
              ...base,
              title: 'Second survey',
              survey_index: 1,
              linked_actions: [{ ...action, valid: true }],
            },
            {
              ...base,
              title: 'Failed survey',
              survey_index: 2,
              end_epoch: 672,
              linked_actions: [
                {
                  ...action,
                  valid: false,
                  invalid_reason: 'end_epoch_mismatch',
                },
              ],
            },
          ],
          next_cursor: null,
        },
      );
      cy.intercept('GET', '**/voting-center/actions/*/survey', {
        action: `${action.tx_hash}#${action.index}`,
        drep: { txHash: txn, index: 1 },
        stakeholder: null,
        spo: null,
        committee: null,
      });
      cy.visit(path);
      cy.get('[data-action-surveys]').within(() => {
        cy.contains('a', 'First survey').should(
          'have.attr',
          'href',
          `/en/cardano-governance-surveys/${txn}/0`,
        );
        cy.contains('a', 'Second survey')
          .closest('li')
          .should('contain.text', 'Used by the Voting Center');
        cy.contains('Failed survey').should(
          'contain.text',
          'its close (epoch 672) is not the action’s expiry (epoch 673)',
        );
      });
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
    });
  it('does not send anonymous visitors to vote even with the GovTool view preference', () => {
    cy.visit(path, {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({ v: 1, governanceActionView: 'govtool' }),
        );
      },
    });
    cy.get('[data-action-main]').should(
      'contain.text',
      'Turnout by voting body',
    );
    cy.get('[data-voting-center-cta], [data-voting-center-notice]').should(
      'not.exist',
    );
  });
});

describe('governance action preference activation (#424)', () => {
  beforeEach(() => {
    stubSignedOutProposalReads();
    cy.intercept('GET', '**/actions-proposals/20/poll/tally', {
      statusCode: 404,
      body: {},
    });
    cy.intercept('GET', '**/actions-proposals/20/polls', {
      statusCode: 404,
      body: {},
    });
    cy.intercept('GET', '**/actions-proposals/freshness?*', {
      stale: true,
      final: false,
    });
    cy.intercept('GET', '**/metrics/catalyst-proposals/*', {
      proposals: 4,
      funded_proposals: 2,
      completed_proposals: 1,
    });
    cy.intercept('**/auth/session', { statusCode: 401, body: {} });
  });
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark'])
      it(`${width}px ${theme}: saves GovTool, follows mandate action and uses the selected head link`, () => {
        cy.viewport(width, 1000);
        cy.visit('/en/cardano-governance-proposals/20', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get('header[data-header-hydrated=true]').should('exist');
        cy.get('[data-wallet-trigger]:visible').click();
        cy.contains('[role=menuitem]', 'Preferences').click();
        cy.contains(
          '[role=dialog] h4 button',
          'Governance action view',
        ).click();
        cy.get('[role=dialog] [role=radiogroup]')
          .filter(
            (_, el) =>
              el.ownerDocument.getElementById(
                el.getAttribute('aria-labelledby')!,
              )?.textContent === 'Governance action view',
          )
          .contains('[role=radio]', /^GovTool$/)
          .click();
        cy.contains(
          '[role=dialog]',
          'Action links show the 1694.io page first, then GovTool. Where there is room for one link, it opens GovTool.',
        ).should('be.visible');
        cy.press(Cypress.Keyboard.Keys.ESC);
        cy.get('[role=dialog]').should('not.exist');
        cy.press(Cypress.Keyboard.Keys.ESC);
        cy.get('[role=menu]').should('not.exist');
        cy.contains('article', 'The on-chain mandate title').within(() => {
          cy.get('[data-reference-links] a').should('have.length', 2);
          cy.contains('a', 'View the action')
            .should(($link) => {
              expect($link).not.to.have.attr('target');
              expect($link).to.have.attr(
                'aria-label',
                'View the action: The on-chain mandate title',
              );
            })
            .click();
        });
        cy.location('pathname').should('equal', path);
        cy.get('[data-action-head-links] a')
          .should('have.length', 1)
          .and('contain', 'Open on GovTool')
          .and('have.attr', 'target', '_blank');
        cy.get('[data-action-head-links]').should('not.contain', 'AdaStat');
        cy.get('[data-voting-center-cta]').should('not.exist');
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.injectAxe();
        cy.checkA11y('[data-governance-action-detail]');
        cy.screenshot(`424-head-${width}-${theme}`, { capture: 'viewport' });
      });

  it('initial action HTML is deterministic despite a saved external choice and links land without a bootstrap redirect', () => {
    cy.visit(path, {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({ v: 1, governanceActionView: 'adastat' }),
        );
      },
    });
    cy.get('[data-action-head-links] a').should('contain', 'Open on AdaStat');
    cy.request({ url: path, followRedirect: false }).then(
      ({ status, headers, body }) => {
        expect(status).to.equal(200);
        expect(headers.location).to.equal(undefined);
        const doc = new DOMParser().parseFromString(body, 'text/html');
        doc
          .querySelectorAll('script,style,template')
          .forEach((el) => el.remove());
        expect(doc.querySelector('main h1')?.textContent).to.equal(
          fixture.record.title,
        );
        expect(doc.querySelector('[data-action-head-links] a')).to.equal(null);
        expect(
          doc.querySelector('link[rel=canonical]')?.getAttribute('href'),
        ).to.equal(`https://www.1694.io${path}`);
        expect(
          doc.querySelector('meta[name=robots]')?.getAttribute('content'),
        ).to.equal('index, follow');
      },
    );
    cy.request('/en/cardano-governance-proposals/20').then(({ body }) => {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      const links = [...doc.querySelectorAll('[data-reference-links] a')];
      expect(links).to.have.length(1);
      expect(links[0].getAttribute('href')).to.equal(path);
      cy.request({ url: links[0].getAttribute('href')!, followRedirect: false })
        .its('status')
        .should('equal', 200);
    });
  });
});
