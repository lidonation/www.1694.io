import { runProductionCypress } from './run-production-cypress.mjs';

await runProductionCypress({
  port: 19461,
  label: 'Entity route',
  backendUrl: 'http://127.0.0.1:19460',
  specs: ['cypress/e2e/Entities/routes.cy.ts'],
});
