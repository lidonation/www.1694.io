// ***********************************************************
// This example support/e2e.ts is processed and
// loaded automatically before your test files.
//
// This is a great place to put global configuration and
// behavior that modifies Cypress.
//
// You can change the location of this file or turn off
// automatically serving support files with the
// 'supportFile' configuration option.
//
// You can read more here:
// https://on.cypress.io/configuration
// ***********************************************************

// Import commands.js using ES2015 syntax:
import './commands';
import './settingsDatabase';
// Pulls in the Window.cardano typing that the browser-wallet specs rely on.
import type {} from '@/models/wallet';
import { stubPublicActionSentiment } from './governanceActionStubs';
import outlook from '../fixtures/governance-outlook.json';

// Alternatively you can use CommonJS syntax:
// require('./commands')

// Registered before per-spec intercepts, so those can override these fixtures.
// Any unstubbed API call fails instead of silently reaching a real service.
beforeEach(() => {
  const backend = Cypress.expose('backendUrl') as string;
  cy.intercept(`${backend}/**`, (request) => {
    throw new Error(`Unstubbed API request: ${request.method} ${request.url}`);
  });
  // Shell footer reads are optional, but Cypress requires explicit fixtures.
  for (const route of [
    'translation-volunteers/metrics',
    'footer/platform-wallet/*',
    'footer/community-feedback/metrics',
    'project-activity/summary',
  ]) {
    cy.intercept('GET', `${backend}/${route}`, { statusCode: 503, body: {} });
  }
  // Rows without metadata look their picture up; a missing one draws initials.
  cy.intercept('GET', `${backend}/dreps/*/metadata`, {
    statusCode: 404,
    body: {},
  });
  // ADA Handle enrichment is passive; a failed lookup leaves rows unchanged.
  cy.intercept('POST', `${backend}/handles/lookup`, {
    statusCode: 503,
    body: {},
  });
  // The homepage survey Spotlight renders nothing when its read fails; survey
  // specs register their own /surveys fixtures, which take precedence.
  cy.intercept(
    { method: 'GET', url: `${backend}/surveys?*`, query: { status: 'open' } },
    { statusCode: 503, body: {} },
  );
  cy.intercept('GET', `${backend}/auth/session`, { statusCode: 401, body: {} });
  cy.intercept('GET', `${backend}/auth/governance/session`, {
    statusCode: 401,
    body: { code: 'governance_sign_in_required' },
  });
  cy.intercept(
    'POST',
    `${backend}/auth/browser-wallet/challenge`,
    (request) => {
      request.reply({
        challengeId: '21ad55eb-5d15-4ae3-a447-35451321e033',
        expiresAt: '2099-01-01',
        networkId: 0,
        dataHex: 'aabb',
        stakeAddress: request.body.stakeAddress,
      });
    },
  );
  cy.intercept('POST', `${backend}/auth/logout`, { success: true });
  // Shell-wide reads behind any signed-in wallet: not a reviewer, no named
  // donations, no claimed profile, no verified governance roles and no Voting
  // Center notices unless a spec says otherwise.
  cy.intercept('GET', `${backend}/donor-names/mine`, []);
  cy.intercept('GET', `${backend}/dreps/my-claimed-profiles`, []);
  // A DRep wallet without a claim fetches its claim challenge up front (#405).
  cy.intercept('POST', `${backend}/dreps/claim-challenge`, (request) => {
    request.reply({
      challengeId: '7f0c2a52-4d55-4b8e-9d0e-0c5b8f6f2a11',
      drepId: request.body.drepId,
      message: 'fixture claim challenge',
      auxiliaryData: 'a0',
      expiresAt: '2099-01-01T00:00:00.000Z',
    });
  });
  cy.intercept('GET', `${backend}/entity-review/queues`, {
    statusCode: 404,
    body: {},
  });
  cy.intercept('GET', `${backend}/auth/governance/roles`, []);
  cy.intercept('GET', `${backend}/voting-center/notifications*`, {
    statusCode: 404,
    body: {},
  });
  cy.intercept('GET', `${backend}/entities/*/me`, {
    state: 'not_signed_in',
    claimPending: false,
  });
  cy.intercept('GET', `${backend}/dreps?*`, {
    fixture: 'drepresexample.json',
  });
  cy.intercept('GET', `${backend}/dreps/epochs/latest/parameters`, {
    epoch: 400,
    gov_action_lifetime: 6,
  });
  cy.intercept('GET', `${backend}/misc/epochs/first`, {
    no: 1,
    start_time: '2022-10-25T00:00:00Z',
  });
  cy.intercept('GET', `${backend}/metrics*`, {
    totalProposals: 1,
    totalAda: 1000,
    meanUsdToAdaConversionRate: 1,
    medianUsdToAdaConversionRate: 1,
    modeUsdToAdaConversionRate: 1,
    intersectNamedAdministrator: 0,
  });
  cy.intercept('GET', `${backend}/misc/metrics*`, {
    ...outlook,
    updatedAt: new Date().toISOString(),
  });
});

beforeEach(() => {
  stubPublicActionSentiment(Cypress.expose('backendUrl') as string);
});

// Home is present in shell journeys too; specs override this empty feed as needed.
beforeEach(() => {
  const backend = Cypress.expose('backendUrl') as string;
  cy.intercept(
    {
      method: 'GET',
      url: `${backend}/governance-actions?*`,
      query: { status: 'voting', sort: 'ending' },
    },
    { data: [], page: 1, pageSize: 24, total: 0, totalPages: 0 },
  );
  cy.intercept('GET', `${backend}/misc/activity/figures`, {
    epoch: outlook.chainEpoch ?? outlook.epoch,
    votes: { total: 0, yes: 0, no: 0, abstain: 0 },
    delegations: { count: 0, dreps: 0, lovelace: '0' },
    notes: { count: 0, dreps: 0 },
    sourceUpdatedAt: null,
  });
  cy.intercept('GET', `${backend}/misc/activity?*`, {
    items: [],
    nextCursor: null,
    prevCursor: null,
    relocated: false,
    count: 0,
    updatedGroups: [],
    headCursor: null,
  });
});
