import { failWithViolations, motionSettled, wcagAaScan } from './axe';

/** Answers what every Voting Center page asks for, for one signed-in voter. */
export function stubVotingCenter(session: {
  role: 'drep' | 'spo';
  credential: string;
}) {
  cy.intercept('GET', '**/auth/session', { statusCode: 401, body: {} });
  cy.intercept('POST', '**/auth/logout', {});
  cy.intercept('GET', '**/auth/governance/session', {
    ...session,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  });
  cy.intercept('GET', '**/auth/governance/roles', []);
  cy.intercept('GET', '**/misc/epochs/first', {
    number: 1,
    start_time: 1666656000,
    end_time: 1666742400,
  });
  cy.intercept('GET', '**/dreps/epochs/latest/parameters', {
    epoch: 613,
    decentralisation_param: 0,
  });
  cy.intercept('GET', '**/voting-center/notifications', {
    items: [],
    unread: 0,
  });
  cy.intercept('GET', '**/voting-center/role-votes/sponsorship', {
    used: 0,
    limit: 5,
    available: true,
  });
  cy.intercept('GET', '**/voting-center/role-votes/queue', { actions: [] });
  cy.intercept('GET', '**/voting-center/role-votes/batches', { batches: [] });
  // The on-chain record is a separate read; voting must work without it.
  cy.intercept('GET', '**/gov-actions/**', { statusCode: 503, body: {} });
  cy.intercept('GET', '**/governance-actions/**', {
    statusCode: 503,
    body: {},
  });
}

export function visitInTheme(path: string, theme: string) {
  cy.visit(path, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.get('html').should('have.attr', 'data-theme', theme);
}

/** Scans the page, or one part of it, and names what failed. */
export function scan(context?: string) {
  motionSettled();
  cy.injectAxe();
  cy.checkA11y(context, wcagAaScan, failWithViolations);
}

export function noSidewaysScroll(width: number) {
  cy.document().should((doc) =>
    expect(doc.documentElement.scrollWidth).to.be.at.most(width),
  );
}
