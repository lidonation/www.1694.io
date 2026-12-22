import 'cypress-axe';
import { motionSettled } from '../../support/axe';

const id = 'drep1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqua9udh';
const cases = [
  { name: 'home', path: '/en', ready: '[data-home-learn]' },
  { name: 'About DReps', path: '/en/dreps', ready: 'article h1' },
  { name: 'CIP-1694', path: '/en/learn/cip-1694', ready: '.cip-markdown' },
  {
    name: 'not found',
    path: '/en/a11y-missing',
    ready: '[data-system-page="not-found"]',
  },
  {
    name: 'unknown DRep',
    path: `/en/dreps/${id}`,
    ready: '[data-system-page="unknown-drep"]',
    voter: { statusCode: 404 },
  },
  {
    name: 'loading',
    path: `/en/dreps/${id}`,
    ready: '[data-route-skeleton="profile"]',
    voter: { statusCode: 404, delay: 120000 },
    status: 'Loading',
  },
  {
    name: 'error',
    path: `/en/dreps/${id}`,
    ready: '[data-system-page="error"]',
    voter: { statusCode: 503 },
    status: 'settings',
  },
] satisfies {
  name: string;
  path: string;
  ready: string;
  voter?: { statusCode: number; delay?: number };
  status?: string;
}[];
const widths = [320, 375, 768, 1024, 1280, 1440, 1535, 1536, 1920];

function noOverflow() {
  cy.document().should((doc) => {
    expect(doc.documentElement.scrollWidth, 'page scroll width').to.be.at.most(
      doc.documentElement.clientWidth,
    );
    expect(doc.body.scrollWidth, 'body scroll width').to.be.at.most(
      doc.documentElement.clientWidth,
    );
  });
}
function grid(width: number) {
  cy.get('main > [data-grow] > .shell-container').should(($container) => {
    const rect = $container[0].getBoundingClientRect();
    const available = $container[0].ownerDocument.documentElement.clientWidth;
    let margin = 16;
    if (width >= 768) margin = 32;
    if (width >= 1024) margin = 40;
    if (width >= 1536) margin = 48;
    const expected = Math.min(
      width >= 1536 ? 1440 : 1200,
      available - margin * 2,
    );
    expect(rect.width, 'content cap').to.be.closeTo(expected, 1);
    expect(rect.left, 'centred content').to.be.closeTo(
      (available - expected) / 2,
      1,
    );
  });
}
function textSpacing() {
  cy.document().then((doc) => {
    const style = doc.createElement('style');
    style.textContent =
      '* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-bottom: 2em !important; }';
    doc.head.append(style);
  });
}

function readableText() {
  cy.document().should((doc) => {
    for (const block of doc.querySelectorAll<HTMLElement>(
      'main p, main h1, main h2, main h3, main h4, main button',
    )) {
      if (
        !block.checkVisibility() ||
        block.closest('.sr-only, [aria-hidden="true"]')
      )
        continue;
      const style = getComputedStyle(block);
      if (
        ['hidden', 'clip'].includes(style.overflowY) &&
        style.webkitLineClamp === 'none'
      )
        expect(
          block.scrollHeight,
          block.textContent?.slice(0, 60),
        ).to.be.at.most(block.clientHeight + 1);
      const previous = block.previousElementSibling;
      if (!previous?.matches('p,h1,h2,h3,h4') || !previous.checkVisibility())
        continue;
      if (
        getComputedStyle(block.parentElement!).display === 'flex' &&
        getComputedStyle(block.parentElement!).flexDirection === 'row'
      )
        continue;
      expect(
        previous.getBoundingClientRect().bottom,
        block.textContent?.slice(0, 60),
      ).to.be.at.most(block.getBoundingClientRect().top + 1);
    }
  });
}

for (const theme of ['light', 'dark']) {
  describe(
    `site accessibility in ${theme}`,
    { defaultCommandTimeout: 10000 },
    () => {
      for (const page of cases) {
        it(`${page.name}: whole-page axe, reference widths and text-spacing reflow`, () => {
          const api = Cypress.expose('backendUrl');
          cy.intercept('GET', `${api}/dreps/*/metadata`, {
            statusCode: 404,
            body: {},
          });
          if ('voter' in page) {
            cy.request('POST', `${api}/__profile-fixture`, {
              id,
              status: page.name === 'loading' ? 503 : page.voter.statusCode,
            });
            cy.intercept('GET', `${api}/dreps/${id}/governance-participation`, {
              participation: null,
              total_actions: null,
              non_participation: null,
              rate: null,
              reason: 'unknown_drep',
              window: { kind: 'since_registration', registration_epoch: null },
            });
            cy.intercept('GET', `${api}/dreps/${id}/rationale-rate`, {
              snapshotEpoch: 594,
              verified: 0,
              votes: 0,
            });
            cy.intercept(
              'GET',
              `${api}/analytics/dreps/${id}/voting-power?*`,
              (request) => {
                const query = new URL(request.url).searchParams;
                request.reply({
                  source: 'dbsync',
                  unit: 'lovelace',
                  from: Number(query.get('from')),
                  to: Number(query.get('to')),
                  epochs: [],
                });
              },
            );
            cy.intercept('GET', `${api}/dreps/*/voter`, {
              ...page.voter,
              body: {},
            });
          }
          cy.viewport(1280, 900);
          if (page.name === 'loading') {
            cy.fixture('drepresexample.json').then((sample) => {
              cy.intercept('GET', `${api}/dreps?*`, {
                ...sample,
                data: [{ ...sample.data[0], view: id, drep_hash_id: id }],
              });
            });
          }
          cy.visit(page.name === 'loading' ? '/en/dreps/list' : page.path, {
            failOnStatusCode: false,
            onBeforeLoad(win) {
              win.localStorage.setItem(
                '1694.preferences',
                JSON.stringify({ v: 1, theme }),
              );
            },
          });
          if (page.name === 'loading') {
            // Client navigation can recover from SSR failure; a document visit instead renders a 503.
            cy.get(`main a[href="${page.path}/timeline"]:visible`)
              .first()
              .click();
          }
          cy.get('html').should('have.attr', 'data-theme', theme);
          cy.get(page.ready, { timeout: 25000 }).should('be.visible');
          cy.document().then((doc) => doc.fonts.ready);
          if (page.name === 'home') {
            cy.contains('812 / 1,204').should('be.visible');
            cy.get('[aria-labelledby="governance-outlook"] dl').each(
              ($list) => {
                expect($list.find('dt').text().trim()).not.to.eq('');
                expect($list.find('dd').text().trim()).not.to.eq('');
              },
            );
            cy.get('[data-voting-segment]')
              .should('have.length', 3)
              .parent()
              .should('have.attr', 'aria-hidden', 'true');
          }
          cy.get('header').not('main header').should('have.length', 1);
          cy.get('main').should('have.length', 1);
          cy.get('footer').should('have.length', 1);
          cy.get('main h1').should('have.length', 1);
          if ('status' in page)
            cy.get('main [role="status"]').should('contain.text', page.status);
          motionSettled();
          cy.injectAxe();
          cy.checkA11y(
            undefined,
            { includedImpacts: ['serious', 'critical'] },
            (violations) => {
              throw new Error(
                JSON.stringify(
                  violations.map(({ id, nodes }) => ({
                    id,
                    nodes: nodes.map(({ target, failureSummary }) => ({
                      target,
                      failureSummary,
                    })),
                  })),
                ),
              );
            },
          );
          for (const width of widths) {
            cy.viewport(width, 900);
            noOverflow();
            grid(width);
          }
          textSpacing();
          for (const width of [320, 640]) {
            cy.viewport(width, 900);
            noOverflow();
            cy.get('main').should('be.visible');
            readableText();
            cy.get('header button:visible').each(($button) => {
              const rect = $button[0].getBoundingClientRect();
              expect(rect.left).to.be.at.least(0);
              expect(rect.right).to.be.at.most(width);
            });
          }
        });
      }
    },
  );
}
