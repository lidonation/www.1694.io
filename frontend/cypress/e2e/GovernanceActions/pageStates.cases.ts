import 'cypress-axe';
import { externalConfig } from '../../../src/lib/external/config';
import { nativeEnter } from '../../support/nativeKeyboard';
import fixture from '../../fixtures/governance-action-route.json';

const mainnetHosts = [
  externalConfig.govtool.mainnet,
  ...Object.values(externalConfig.explorers).map(
    (explorer) => explorer.hosts.mainnet,
  ),
].map((url) => new URL(url).hostname);
const base = '/en/cardano-governance-actions';

describe('governance action page states (#421)', () => {
  beforeEach(() =>
    cy.request(
      'POST',
      `${Cypress.expose('backendUrl')}/__action-page-fixture`,
      {},
    ),
  );
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark'])
      for (const [id, status, title, state] of [
        [fixture.unknownId, 404, 'Governance action not found', 'unknown'],
        [
          fixture.unavailableId,
          503,
          'We could not load this governance action',
          'unavailable',
        ],
        [
          '<img src=x onerror=alert(1)>',
          404,
          'Governance action not found',
          'markup',
        ],
      ] as const)
        it(`${status}: ${width}px ${theme}: has a safe server heading and recovery`, () => {
          cy.intercept('**/auth/session', { statusCode: 401, body: {} });
          const url = `${base}/${encodeURIComponent(id)}`;
          cy.request({ url, failOnStatusCode: false }).then((response) => {
            expect(response.status).to.equal(status);
            expect(response.headers['x-robots-tag']).to.contain('noindex');
            const doc = new DOMParser().parseFromString(
              response.body,
              'text/html',
            );
            expect(doc.querySelectorAll('main h1')).to.have.length(1);
            expect(doc.querySelector('main h1')?.textContent).to.equal(title);
            expect(doc.querySelector('main img')).to.equal(null);
            if (status === 404)
              expect(doc.querySelector('main')?.textContent).to.contain(id);
          });
          cy.viewport(width, 900);
          cy.visit(url, {
            failOnStatusCode: false,
            onBeforeLoad(win) {
              win.localStorage.setItem(
                '1694.preferences',
                JSON.stringify({ v: 1, theme }),
              );
            },
          });
          cy.get('main h1').should('have.text', title);
          cy.get('html').should('have.attr', 'data-theme', theme);
          cy.document().then((doc) =>
            expect(doc.documentElement.scrollWidth).to.be.at.most(width),
          );
          cy.injectAxe();
          cy.checkA11y('main');
          cy.screenshot(`421-${state}-${width}-${theme}`);
          if (status === 404) {
            cy.contains('main a', 'All governance actions')
              .focus()
              .should('have.focus')
              .click();
            cy.location('pathname').should('equal', base);
          } else {
            cy.get('[data-action-page-error]', { timeout: 15000 }).should(
              'have.attr',
              'data-action-interactive',
              'true',
            );
            cy.contains('main button', 'Try again')
              .focus()
              .should('have.focus');
            nativeEnter();
            cy.get('main h1').should('have.text', title);
          }
        });
});

const configure = (state: Record<string, unknown> = {}) =>
  cy.request(
    'POST',
    `${Cypress.expose('backendUrl')}/__action-page-fixture`,
    state,
  );
const actionPath = `${base}/${fixture.record.id}`;
describe('full governance action states (#421)', () => {
  beforeEach(() => {
    configure();
    cy.intercept('**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('**/epochs/latest/parameters', { epoch: 670 });
  });
  let releaseRead: (() => void) | undefined;
  afterEach(() => {
    cy.then(() => {
      releaseRead?.();
      releaseRead = undefined;
    });
    configure();
  });
  it('distinguishes an actual API 500 from not found and retries the same document successfully', () => {
    configure({ status: 500 });
    cy.request({ url: actionPath, failOnStatusCode: false }).then(
      ({ status, body }) => {
        expect(status).to.equal(503);
        expect(body).to.contain('We could not load this governance action');
      },
    );
    cy.visit(actionPath, { failOnStatusCode: false });
    cy.get('main h1').should(
      'have.text',
      'We could not load this governance action',
    );
    configure();
    cy.get('[data-action-page-error]', { timeout: 15000 }).should(
      'have.attr',
      'data-action-interactive',
      'true',
    );
    cy.contains('button', 'Try again').focus();
    nativeEnter();
    cy.get('main h1', { timeout: 15000 })
      .should('have.text', fixture.record.title)
      .and('be.visible');
  });

  for (const width of [375, 1280])
    for (const theme of ['light', 'dark']) {
      const visitAction = (governanceActionView = '1694') =>
        cy.visit(actionPath, {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme, governanceActionView }),
            );
          },
        });
      it(`${width}px ${theme}: loads with skeletons without a streaming server boundary`, () => {
        cy.viewport(width, 900);
        cy.visit(base, {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.intercept(
          {
            method: 'GET',
            url: `**/cardano-governance-actions/${fixture.record.id}*`,
            headers: { rsc: '1' },
            times: 1,
          },
          () =>
            new Promise<void>((resolve) => {
              releaseRead = resolve;
            }),
        ).as('enterAction');
        cy.get(`a[href="${actionPath}"]`).filter(':visible').first().click();
        cy.contains('Loading the governance action…').should('be.visible');
        cy.get('[data-action-page-loading] [data-skeleton]').should(
          'have.length',
          4,
        );
        cy.injectAxe();
        cy.checkA11y('[data-action-page-loading]');
        cy.then(() => {
          expect(releaseRead).to.be.a('function');
          releaseRead?.();
          releaseRead = undefined;
        });
        cy.wait('@enterAction');
        cy.get('main h1', { timeout: 15000 })
          .should('have.text', fixture.record.title)
          .and('be.visible');
        cy.get('[data-action-page-loading]').should('not.exist');
      });
      it(`${width}px ${theme}: stale real record survives failed/unknown refresh and clears only on fresh data`, () => {
        cy.viewport(width, 900);
        configure({ stale: true });
        cy.request(actionPath).then(({ body, status, headers }) => {
          expect(status).to.equal(200);
          expect(headers['x-robots-tag']).to.contain('noindex');
          const doc = new DOMParser().parseFromString(body, 'text/html');
          expect(doc.querySelector('main h1')?.textContent).to.equal(
            fixture.record.title,
          );
          expect(doc.querySelector('main h1')?.closest('[hidden]')).to.equal(
            null,
          );
          expect(doc.querySelector('[data-action-source]')?.textContent)
            .to.contain('Data may be stale')
            .and.contain('Epoch 668');
        });
        visitAction();
        cy.get('[data-governance-action-detail]', { timeout: 15000 }).should(
          'have.attr',
          'data-action-interactive',
          'true',
        );
        cy.contains('Data may be stale').should('be.visible');
        cy.contains('Turnout by voting body').should('be.visible');
        cy.injectAxe();
        cy.checkA11y('[data-governance-action-detail]');
        cy.screenshot(`421-stale-${width}-${theme}`);
        cy.intercept(
          'GET',
          `**/cardano-governance-actions/${fixture.record.id}*`,
        ).as('refreshAction');
        configure({ status: 500 });
        cy.contains('button', 'Check again').click();
        cy.wait('@refreshAction').then(({ response }) => {
          expect(response?.statusCode).to.equal(200);
          expect(response?.headers['content-type']).to.contain(
            'text/x-component',
          );
        });
        cy.contains('Turnout by voting body').should('be.visible');
        cy.contains('Data may be stale').should('be.visible');
        cy.contains('We could not load this governance action').should(
          'not.exist',
        );
        configure({ stale: null });
        cy.contains('button', 'Check again').click();
        cy.wait('@refreshAction').then(({ response }) => {
          expect(response?.statusCode).to.equal(200);
          expect(response?.headers['content-type']).to.contain(
            'text/x-component',
          );
        });
        cy.contains('Data may be stale').should('be.visible');
        configure({ stale: false });
        cy.contains('button', 'Check again').click();
        cy.wait('@refreshAction').then(({ response }) => {
          expect(response?.statusCode).to.equal(200);
          expect(response?.headers['content-type']).to.contain(
            'text/x-component',
          );
        });
        cy.contains('Data may be stale').should('not.exist');
      });
      it(`${width}px ${theme}: Preview handoffs and copied ID are explicit and accessible`, () => {
        cy.viewport(width, 900);
        visitAction('govtool');
        cy.get('[data-governance-action-detail]', { timeout: 15000 }).should(
          'have.attr',
          'data-action-interactive',
          'true',
        );
        cy.contains('Source: Cardano preview').should('be.visible');
        cy.get('[data-governance-action-detail] a[href^="http"]').should(
          ($links) => {
            expect($links.length).to.be.greaterThan(0);
            for (const anchor of [...$links])
              expect(mainnetHosts).not.to.include(
                new URL((anchor as HTMLAnchorElement).href).hostname,
              );
            expect(
              [...$links].some(
                (anchor) =>
                  new URL((anchor as HTMLAnchorElement).href).hostname ===
                  'preview.gov.tools',
              ),
            ).to.equal(true);
          },
        );
        cy.window().then((win) =>
          cy
            .wrap(cy.stub(win.navigator.clipboard, 'writeText').resolves())
            .as('copyId'),
        );
        cy.get('[data-governance-action-detail] button')
          .filter((_, button) => {
            const ids =
              button.getAttribute('aria-labelledby')?.split(/\s+/) ?? [];
            return (
              ids
                .map(
                  (id) => button.ownerDocument.getElementById(id)?.textContent,
                )
                .join(' ')
                .trim() === 'Copy governance action ID'
            );
          })
          .focus();
        nativeEnter();
        cy.get('@copyId').should('have.been.calledWith', fixture.record.id);
        cy.contains('[role="status"]', 'Governance action ID copied')
          .should('be.visible')
          .and('have.attr', 'aria-atomic', 'true');
        cy.injectAxe();
        cy.checkA11y('[data-governance-action-detail]');
        cy.screenshot(`421-copied-preview-${width}-${theme}`);
      });
    }
});
