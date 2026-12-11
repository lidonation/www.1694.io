/** Control endpoint of the disposable Pulse API (`scripts/pulse-browser-fixture.mjs`). */
export const pulseFixtureUrl = () =>
  (Cypress.expose('pulseFixtureUrl') as string | undefined) ??
  `${Cypress.expose('backendUrl')}/__pulse`;

/** Sets fixture state; only call after `preparePulseFixture` checked the host. */
export const pulseFixtureControl = (state: object) =>
  cy.request('POST', pulseFixtureUrl(), state);

/**
 * Resets the fixture before each journey. Control writes are restricted to a
 * loopback HTTP API, and only that API may bypass the shared unstubbed-call
 * guard in `support/e2e.ts` (the dev harness runs without that support file).
 */
export function preparePulseFixture() {
  const url = new URL(pulseFixtureUrl());
  expect(url.protocol).to.eq('http:');
  expect(['localhost', '127.0.0.1']).to.include(url.hostname);
  if (!Cypress.expose('pulseFixtureUrl')) {
    cy.intercept(
      {
        method: 'GET',
        hostname: url.hostname,
        port: Number(url.port),
        pathname: /^\/misc\/activity(?:\/.*)?$/,
      },
      (request) => request.continue(),
    );
  }
  pulseFixtureControl({ reset: true });
}
