import { TIMELINE_TEST_ID } from '../../../src/tests/fixtures/timeline';
import { voteActionId } from '../../../src/tests/fixtures/votes';
import { checkHandoffs } from '../../support/phase8Handoffs';

const timeline = `/en/dreps/${TIMELINE_TEST_ID}/timeline`;
const votes = `/en/dreps/${TIMELINE_TEST_ID}/votes`;
const action = voteActionId(5);
const feed = '[data-timeline-hydrated="true"]:visible';
const record = '[data-votes-hydrated="true"]:visible';
const govTool = 'preview.gov.tools';
const adaStat = 'preview.adastat.net';
beforeEach(() => {
  // Fixture data only: never run these handoff checks against a live backend.
  const backend = new URL(Cypress.expose('backendUrl') as string);
  expect(backend.hostname).to.be.oneOf(['localhost', '127.0.0.1']);
  // Let the loopback archive fixture answer instead of the unstubbed-request guard.
  cy.intercept(
    {
      method: 'GET',
      hostname: backend.hostname,
      port: Number(backend.port),
      pathname: /^\/dreps\/(?:vote-rationale$|drep1[^/]+\/)/,
    },
    (request) => request.continue(),
  );
});

function assertPreviewLinks() {
  cy.document().should((document) => {
    expect(
      checkHandoffs(document, 'preview').violations,
      document.location.pathname,
    ).to.deep.equal([]);
  });
}

function assertVoteDestinations(view: '1694' | 'govtool' | 'adastat') {
  const externalHost =
    view === 'govtool' ? govTool : view === 'adastat' ? adaStat : null;
  cy.get<HTMLAnchorElement>(
    `${record} #action-${action} [data-reference-links] a`,
  ).should(($links) => {
    const [internal, external] = Array.from($links);
    expect($links).to.have.length(externalHost ? 2 : 1);
    expect(new URL(internal.href).origin).to.equal(
      internal.ownerDocument.location.origin,
    );
    expect(new URL(internal.href).pathname).to.equal(
      `/en/cardano-governance-actions/${action}`,
    );
    if (externalHost) {
      expect(new URL(external.href).hostname).to.equal(externalHost);
      expect(external.target).to.equal('_blank');
      expect(external.relList.contains('noopener')).to.equal(true);
      expect(external.relList.contains('noreferrer')).to.equal(true);
    }
  });
}

it('reports a rendered link on the opposite network in either direction', () => {
  cy.visit('/en');
  cy.document().then((document) => {
    for (const [network, url] of [
      ['preview', 'https://www.cardanoscan.io/transaction/example'],
      ['preview', 'https://www.1694.io/en/dreps/list'],
      ['mainnet', 'https://preview.adastat.net/governances/example'],
    ] as const) {
      const anchor = document.createElement('a');
      anchor.href = url;
      document.body.append(anchor);
      expect(checkHandoffs(document, network).violations).to.include(url);
      anchor.remove();
    }
  });
});

it('follows a public Timeline reference to the linked vote on page two and its GovTool destination', () => {
  cy.visit(timeline, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, governanceActionView: 'govtool' }),
      );
    },
  });
  cy.get(feed)
    .contains('a', /^Rationale and tally$/)
    .first()
    .as('reference');
  cy.get('@reference')
    .closest('article')
    .find(`a[href^="https://${govTool}/"]`)
    .should('have.length', 1);
  cy.get('@reference').click();
  cy.location('pathname').should('eq', votes);
  cy.location('search').should('eq', `?action=${action}&page=2`);
  cy.get(`${record} #action-${action}`)
    .should('be.focused')
    .and('contain.text', 'Show less');
  assertVoteDestinations('govtool');
  cy.get(`${record} #action-${action} a[href^="https://${govTool}/"]`)
    .should('have.attr', 'aria-label')
    .and('match', /GovTool.*new tab/i);
});

it('keeps Preview handoffs on Preview across rendered pages and all saved action-view choices', () => {
  for (const path of ['/en', '/en/dreps/list', '/en/learn/cip-1694']) {
    cy.visit(path);
    cy.get('main h1').should('be.visible');
    assertPreviewLinks();
  }
  cy.visit(timeline);
  cy.get(feed)
    .contains('a', /^Rationale and tally$/)
    .should('exist');
  assertPreviewLinks();
  for (const governanceActionView of ['1694', 'govtool', 'adastat'] as const) {
    cy.visit(`${votes}?action=${action}`, {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({ v: 1, governanceActionView }),
        );
      },
    });
    assertVoteDestinations(governanceActionView);
    assertPreviewLinks();
  }
});
