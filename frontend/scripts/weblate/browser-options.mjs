import { readFileSync } from 'node:fs';
export function captureOptions(suite, options, backendUrl) {
  if (process.env.WEBLATE_CAPTURE !== '1') return options;
  if (
    process.env.PROFILE_BROWSER_REUSE_BUILD &&
    !readFileSync('.next/server/app-paths-manifest.json', 'utf8').includes(
      '/api/weblate-capture/route',
    )
  )
    throw new Error('Capture mode cannot reuse a normal build');
  const specs = {
    profile: [
      'cypress/weblate/profile.cy.ts',
      'cypress/weblate/scenarios.cy.ts',
      'cypress/fixturesBrowser/profileLocales.cy.ts',
      'cypress/e2e/WalletConnection/profileSubmission.cy.ts',
      'cypress/e2e/WalletConnection/profileHosting.cy.ts',
      'cypress/e2e/Locales/walletMessages.cy.ts',
    ],
    votes: ['cypress/weblate/votes.cy.ts', 'cypress/dev/rationale.cy.ts'],
  };
  return {
    ...options,
    configFile: 'cypress.weblate.config.ts',
    spec: specs[suite] || `cypress/weblate/${suite}.cy.ts`,
    expose: {
      ...options.expose,
      ...options.env,
      backendUrl,
      weblateCapture: true,
    },
    config: {
      ...options.config,
      specPattern: [
        'cypress/weblate/**/*.cy.ts',
        'cypress/fixturesBrowser/profileLocales.cy.ts',
        'cypress/e2e/Locales/walletMessages.cy.ts',
        'cypress/e2e/WalletConnection/profileSubmission.cy.ts',
        'cypress/e2e/WalletConnection/profileHosting.cy.ts',
        'cypress/dev/rationale.cy.ts',
      ],
    },
  };
}
