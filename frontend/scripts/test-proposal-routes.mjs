import { runProductionCypress } from './run-production-cypress.mjs';

await runProductionCypress({
  port: 19451,
  label: 'Proposal route',
  backendUrl: 'http://127.0.0.1:19450',
  specs: [
    'cypress/e2e/Proposals/routes.cy.ts',
    'cypress/e2e/Proposals/cycle-list.cy.ts',
    'cypress/e2e/ProposalDetail/proposalDetailHonestError.cy.ts',
  ],
});
