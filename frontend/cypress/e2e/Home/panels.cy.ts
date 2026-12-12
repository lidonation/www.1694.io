import { bech32 } from 'bech32';
import type axe from 'axe-core';
import type { ActivityItem, ActivityPage } from '../../../types/activity';

const actionId = (i: number) =>
  bech32.encode(
    'gov_action',
    bech32.toWords(Uint8Array.from([...Array(32).fill(i + 1), 0])),
    120,
  );
const backend = () => Cypress.expose('backendUrl') as string;
const longName =
  'Cardano Governance Research Collective of East Africa and the Swahili-speaking community '.repeat(
    3,
  );
function page(): ActivityPage {
  const kinds = [
    'vote',
    'note',
    'delegation',
    'vote',
    'vote',
    'delegation',
    'vote',
  ] as const;
  const names = [
    'DRep 0',
    'DRep 1',
    'DRep 2',
    null,
    longName,
    'DRep 5',
    'DRep 6',
  ];
  const votes = ['yes', 'no', 'yes', 'abstain', 'no', 'yes', 'yes'] as const;
  const items: ActivityItem[] = kinds.map((kind, i) => ({
    kind,
    id: `${i}`,
    cursor: `${i}`,
    time: `${i}`,
    timestamp: '2026-11-27T09:00:00Z',
    epoch: 594,
    drep: {
      id: `drep1test${i}`,
      name: names[i],
    },
    ...(kind === 'vote'
      ? ({
          vote: votes[i],
          action: {
            id: actionId(i),
            title: `Governance action ${i}`,
            type: 'InfoAction',
          },
        } as const)
      : {}),
    ...(kind === 'note' ? { title: 'Why I voted No' } : {}),
    ...(kind === 'delegation'
      ? {
          amountAda: '1250000',
          stakeAddress: 'stake1abcdefghijklmnopqrstuvwxyz',
        }
      : {}),
  }));
  return {
    items,
    nextCursor: null,
    prevCursor: null,
    relocated: false,
    count: 7,
    updatedGroups: [],
    headCursor: null,
  };
}
function feed(extra = {}) {
  cy.intercept('GET', `${backend()}/misc/activity?*`, {
    ...page(),
    ...extra,
  }).as('activity');
}
function visit(theme = 'light') {
  cy.visit('/en', {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.wait('@activity')
    .its('request.query')
    .should('include', { limit: '7', minDelegationAda: '500' });
  cy.get('[data-home-activity] [data-entry-id]').should('have.length', 7);
  cy.get('html').should('have.attr', 'data-theme', theme);
}
for (const width of [375, 768, 1280, 1536]) {
  for (const theme of ['light', 'dark']) {
    it(`preserves the specified lower-page layout at ${width}px in ${theme}`, () => {
      feed();
      cy.viewport(width, 1000);
      visit(theme);
      cy.document().should((doc) => {
        expect(doc.documentElement.scrollWidth).to.be.at.most(
          doc.documentElement.clientWidth,
        );
        const rect = (selector: string) =>
          doc.querySelector(selector)!.getBoundingClientRect();
        const band = rect('[data-home-band]');
        const activity = rect('[data-home-activity]');
        const learn = rect('[data-home-learn]');
        const gov = rect('[data-home-take-part]');
        expect(band.bottom).to.be.lessThan(activity.top);
        expect(
          Math.abs(band.width - rect('.home-lower-columns').width),
        ).to.be.lessThan(2);
        if (width === 1536) {
          expect(Math.abs(learn.top - activity.top)).to.be.lessThan(2);
          // The OS scrollbar can consume part of the 1536px canvas.
          const track = (band.width - 11 * 24) / 12;
          expect(
            Math.abs(activity.width - (8 * track + 7 * 24)),
          ).to.be.lessThan(2);
          expect(Math.abs(learn.width - (4 * track + 3 * 24))).to.be.lessThan(
            2,
          );
          expect(learn.left).to.be.greaterThan(activity.right);
        } else expect(learn.top).to.be.greaterThan(activity.bottom);
        expect(gov.top).to.be.greaterThan(learn.bottom);
        const cards = doc.querySelectorAll('.home-learn-link');
        const a = cards[0].getBoundingClientRect(),
          b = cards[1].getBoundingClientRect();
        if (width === 768 || width === 1280)
          expect(Math.abs(a.top - b.top)).to.be.lessThan(2);
        else expect(b.top).to.be.greaterThan(a.bottom);
        const name = doc.querySelectorAll<HTMLElement>(
          '.home-activity-profile',
        )[4];
        expect(name.clientHeight).to.be.at.most(
          parseFloat(getComputedStyle(name).lineHeight) * 2 + 1,
        );
        expect(name.scrollHeight).to.be.greaterThan(name.clientHeight);
      });

      cy.assertHeadingHierarchy();
    });
  }
}
it('opens the DRep from the row hit area, without hijacking its separate GovTool link', () => {
  feed();
  visit();
  cy.get('.home-activity-row')
    .first()
    .find('a:not(.home-activity-profile)')
    .should('have.attr', 'target', '_blank')
    .should('have.attr', 'href')
    .and('include', `/governance_actions/${actionId(0)}`);
  cy.intercept('GET', `${backend()}/dreps/**`, {
    drep_id: 1,
    drep_voter_id: 'drep1test0',
    drep_name: 'DRep 0',
  });
  cy.get('.home-activity-row').first().click(10, 10);
  cy.location('pathname').should('eq', '/en/dreps/drep1test0');
});
it('links to Pulse and keeps keyboard order across the 1536px columns', () => {
  feed();
  cy.viewport(1536, 1000);
  visit();
  cy.get('[data-home-band] a[href$="/dreps/register"]').should('be.visible');
  cy.contains('[data-home-band] a', 'Claim your profile').focus();
  cy.focused().should('contain.text', 'Claim your profile');
  cy.press(Cypress.Keyboard.Keys.TAB);
  cy.focused().should('have.class', 'home-activity-profile');
  cy.get('[data-home-activity] a').last().focus();
  cy.press(Cypress.Keyboard.Keys.TAB);
  cy.focused().should('have.attr', 'href', '/en/dreps');
  cy.press(Cypress.Keyboard.Keys.TAB);
  cy.focused().should('have.attr', 'href', '/en/learn/cip-1694');
  cy.press(Cypress.Keyboard.Keys.TAB);
  cy.focused().should('have.attr', 'href', '/en/dreps/register');
  cy.press(Cypress.Keyboard.Keys.TAB);
  cy.focused().should('have.attr', 'href', '/en/voting-center');
  cy.get('[data-home-activity] a').last().click();
  cy.location('pathname').should('eq', '/en/cardano-governance-pulse');
});
it('keeps Learn and Take part usable while activity is loading', () => {
  cy.intercept('GET', `${backend()}/misc/activity?*`, {
    delay: 1500,
    body: page(),
  }).as('activity');
  cy.visit('/en');
  cy.contains('Loading recent activity').should('be.visible');
  cy.get('[data-activity-skeleton]').should('have.length', 7);
  cy.get('[data-home-learn]').should('contain.text', 'About DReps');
  cy.get('[data-home-take-part] a[href="/en/voting-center"]').should(
    'contain.text',
    'Open the Voting Center',
  );
  cy.wait('@activity');
  cy.get('[data-home-activity] [data-entry-id]').should('have.length', 7);
});
it('recovers activity in place after an error and represents an empty feed', () => {
  cy.intercept('GET', `${backend()}/misc/activity?*`, {
    statusCode: 503,
    body: {},
  }).as('activity');
  cy.visit('/en');
  cy.contains('We could not load recent activity', { timeout: 20000 }).should(
    'be.visible',
  );
  feed({ items: [], count: 0 });
  cy.contains('button', 'Try again').click();
  cy.contains('No recent activity').should('be.visible');
  cy.get('[data-home-learn]').should('contain.text', 'CIP-1694');
  cy.get('[data-home-activity] a').should('contain.text', 'See all activity');
});

for (const theme of ['light', 'dark']) {
  it(`has no automated accessibility violations in the lower page in ${theme}`, () => {
    feed();
    cy.viewport(1280, 1000);
    visit(theme);
    cy.readFile('node_modules/axe-core/axe.min.js').then((source) =>
      cy.window().then(async (win) => {
        // Run the trusted axe dependency in the application, not the runner document.
        const script = win.document.createElement('script');
        script.textContent = source;
        win.document.head.append(script);
        const engine = (win as unknown as Window & { axe: typeof axe }).axe;
        const { violations } = await engine.run('.home-panels');
        expect(
          violations.map(({ id, nodes }) => ({
            id,
            targets: nodes.map((n) => n.target),
          })),
        ).to.deep.equal([]);
      }),
    );
  });
}
