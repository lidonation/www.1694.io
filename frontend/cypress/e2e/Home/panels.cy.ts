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
    5,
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
        const name = doc.querySelector<HTMLElement>(
          '[data-home-activity] [data-entry-id="vote:4"] a[href*="/dreps/"] > .line-clamp-2',
        )!;
        expect(name.clientHeight).to.be.at.most(
          parseFloat(getComputedStyle(name).lineHeight) * 2 + 1,
        );
        expect(name.scrollHeight).to.be.greaterThan(name.clientHeight);
      });

      // Timeline entry titles are the h4s beneath their epoch's h3.
      cy.assertHeadingHierarchy(true);
      cy.get('main h4, main h5, main h6').should(($headings) => {
        expect($headings).to.have.length(7);
        for (const heading of $headings) {
          expect(heading.tagName).to.equal('H4');
          expect(heading.closest('[data-home-activity] [data-entry-id]')).not.to
            .be.null;
        }
      });
    });
  }
}
it('keeps the DRep and governance action links distinct in each Timeline entry', () => {
  feed();
  visit();
  cy.get('[data-home-activity] [data-entry-id="vote:0"]').within(() => {
    cy.contains('Governance action 0').should('be.visible');
    cy.get('a[href*="cardano-governance-actions"]').should(
      'have.attr',
      'href',
      `/en/cardano-governance-actions/${actionId(0)}`,
    );
    cy.get('a[href="/en/dreps/drep1test0/timeline"]')
      .should('be.visible')
      .click();
  });
  cy.location('pathname').should('eq', '/en/dreps/drep1test0/timeline');
});
it('links to Pulse and keeps keyboard order across the 1536px columns', () => {
  feed();
  cy.viewport(1536, 1000);
  visit();
  cy.get('[data-home-band] a[href$="/dreps/register"]').should('be.visible');
  cy.contains('[data-home-band] a', 'Claim your profile').focus();
  cy.focused().should('contain.text', 'Claim your profile');
  cy.press(Cypress.Keyboard.Keys.TAB);
  cy.focused().should(($focused) => {
    expect(
      $focused[0].closest('[data-entry-id]')?.getAttribute('data-entry-id'),
    ).to.equal('vote:0');
  });
  cy.press(Cypress.Keyboard.Keys.TAB);
  cy.focused().should('have.attr', 'href', '/en/dreps/drep1test0/timeline');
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
it('keeps Learn and Take part usable while the activity request is pending', () => {
  let release!: () => void;
  let requested = false;
  const pending = new Cypress.Promise<void>((resolve) => {
    release = resolve;
  });
  cy.intercept('GET', `${backend()}/misc/activity?*`, (request) => {
    requested = true;
    return pending.then(() => request.reply(page()));
  }).as('activity');
  cy.visit('/en');
  cy.get('[data-home-activity]').should(() => expect(requested).to.equal(true));
  cy.get('[data-home-activity] [data-entry-id]').should('not.exist');
  cy.get('[data-home-learn]').should('contain.text', 'About DReps');
  cy.get('[data-home-take-part] a[href="/en/voting-center"]').should(
    'contain.text',
    'Open the Voting Center',
  );
  cy.then(() => release());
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
  cy.get('[data-home-activity]')
    .contains('button', 'Try again', { timeout: 20000 })
    .should('be.enabled');
  feed({ items: [], count: 0 });
  cy.get('[data-home-activity]').contains('button', 'Try again').click();
  cy.wait('@activity');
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
