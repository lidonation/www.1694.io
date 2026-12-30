import 'cypress-axe';
import { motionSettled, wcagAaScan } from '../../support/axe';
import { headingViolations } from '../../support/headingHierarchy';
import {
  setThemePreference,
  stubAccountReads,
  stubDRepSession,
} from '../../support/accountFixtures';

const profile = '/en/cardano-treasury-funded-entities/kijani-labs';
const order = [
  'identity',
  'governance-actions',
  'proposals',
  'funds',
  'linked-wallets',
  'dispute',
];
const box = (name: string) =>
  cy
    .get(`[data-entity-section="${name}"]`)
    .then(($section) => $section[0].getBoundingClientRect());

const waitForReveal = () =>
  cy.get('main').should(($main) => {
    for (const reveal of $main[0].querySelectorAll('[data-content-reveal]'))
      expect(
        reveal.ownerDocument.defaultView!.getComputedStyle(reveal).opacity,
      ).to.equal('1');
  });

describe('entity profile (#504)', () => {
  for (const width of [375, 1280]) {
    it(`${width} px: one h1, h2 sections in document order, no overflow`, () => {
      cy.viewport(width, 900);
      cy.visit(profile);
      cy.get('main h1')
        .should('have.length', 1)
        .and('have.text', 'Kijani Labs');
      cy.get('[data-entity-section]')
        .should('have.length', order.length)
        .should(($sections) => {
          expect(
            [...$sections].map((s) => s.getAttribute('data-entity-section')),
          ).to.deep.equal(
            width < 1024
              ? order
              : [
                  'identity',
                  'linked-wallets',
                  'dispute',
                  'governance-actions',
                  'proposals',
                  'funds',
                ],
          );
          for (const section of $sections)
            expect(section.querySelector('h2'), section.id).not.to.equal(null);
        });
      cy.document().then((doc) => {
        expect(headingViolations(doc.querySelector('main')!)).to.deep.equal([]);
        expect(doc.documentElement.scrollWidth).to.be.at.most(width);
      });
      if (width === 375) {
        // Below 1024 px the visual order is the document order.
        cy.wrap(order).each((name: string, index: number) => {
          if (index === 0) return;
          box(order[index - 1]).then((previous) =>
            box(name).its('top').should('be.greaterThan', previous.top),
          );
        });
      } else {
        // From 1024 px Identity, Linked wallets and the dispute link form the right column.
        box('governance-actions').then((main) => {
          for (const side of ['identity', 'linked-wallets', 'dispute'])
            box(side)
              .its('left')
              .should('be.greaterThan', main.right - 1);
          for (const left of ['proposals', 'funds'])
            box(left).its('left').should('equal', main.left);
        });
        box('identity').then((identity) =>
          box('linked-wallets')
            .its('top')
            .should('be.greaterThan', identity.bottom - 1),
        );
      }
      cy.injectAxe();
      motionSettled();
      cy.checkA11y('main', wcagAaScan);
    });
  }

  it('keeps identity, wallets and dispute together without covering the action list', () => {
    cy.viewport(1280, 540);
    cy.visit(profile);
    cy.document().then((doc) => doc.fonts.ready);
    waitForReveal();
    const rail = '[data-entity-section="identity"]';
    // The server renders stacked order; wait for the desktop rail to assemble
    // before calculating a scroll offset from its initial position.
    cy.get('[data-reading-rail] [data-entity-section="linked-wallets"]').should(
      'be.visible',
    );
    cy.get(rail).then(([identity]) => {
      const win = identity.ownerDocument.defaultView!;
      cy.scrollTo(0, win.scrollY + identity.getBoundingClientRect().top + 200);
    });
    cy.get(rail).should(([identity]) => {
      expect(identity.getBoundingClientRect().top).to.be.closeTo(24, 1);
      const column = identity.closest('[data-reading-rail]')!;
      expect(
        column.contains(
          identity.ownerDocument.querySelector(
            '[data-entity-section="linked-wallets"]',
          ),
        ),
      ).to.equal(true);
      expect(
        column.contains(
          identity.ownerDocument.querySelector(
            '[data-entity-section="dispute"]',
          ),
        ),
      ).to.equal(true);
      expect(column.getBoundingClientRect().bottom).to.be.at.most(540);
    });
  });

  it('profile to a governance action and back', () => {
    cy.viewport(1280, 900);
    cy.visit(profile);
    cy.get('[data-entity-section="governance-actions"] article')
      .first()
      .within(() => cy.contains('a', 'View the action').click());
    cy.location('pathname').should(
      'match',
      /^\/en\/cardano-governance-actions\/gov_action1/,
    );
    cy.get('main h1').should('contain.text', 'Public governance action');
    cy.go('back');
    cy.location('pathname').should('equal', profile);
    cy.get('main h1').should('have.text', 'Kijani Labs');
  });
});

// kijani-managed is the fixture API's claimed copy with two links in force.
const managedPath = '/en/cardano-treasury-funded-entities/kijani-managed';
const approved = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  state: 'approved',
  email: 'amina@kijanilabs.example',
  submittedAt: '2026-11-10T00:00:00+00:00',
  reviewStartedAt: '2026-11-11T00:00:00+00:00',
  decidedAt: '2026-11-14T00:00:00+00:00',
  reason: null,
};
const amina = {
  name: 'Amina Otieno',
  role: 'Operations lead',
  since: approved.decidedAt,
  you: true,
};
const joseph = {
  name: 'Joseph Mwangi',
  role: 'CTO',
  since: '2026-12-05T08:00:00+00:00',
  you: false,
};
const managerAnswer = (managers: object[], extra: object = {}) => ({
  state: 'manager',
  claimPending: false,
  claim: approved,
  managers,
  claimWaitingSince: null,
  secondManager: null,
  ...extra,
});
// Profile, Body of work and Record; a manager also gets Edit details and Linked wallets.
const sectionLinks = () => cy.get('nav[aria-label="Entity sections"] a');
const fitsAt = (width: number) =>
  cy
    .document()
    .then((doc) =>
      expect(doc.documentElement.scrollWidth).to.be.at.most(width),
    );
/** Signs in and answers /me, the details and Stop managing from `state`. */
function managedSession(state: { me: object; profile?: object }) {
  stubAccountReads();
  cy.intercept('GET', '**/auth/oauth/providers*', []);
  stubDRepSession();
  // The account menu asks whether this session reviews; it does not.
  cy.intercept('GET', '**/entity-review/queues', { statusCode: 404, body: {} });
  cy.intercept('GET', '**/donor-names/mine', []);
  cy.intercept('GET', '**/entities/kijani-managed/me', (req) =>
    req.reply({ statusCode: 200, body: state.me }),
  ).as('me');
  cy.intercept('GET', '**/entities/kijani-managed/details', {
    published: [],
    changes: [],
  });
  // The client re-reads the public profile after Stop managing.
  cy.intercept('GET', /\/entities\/kijani-managed$/, (req) =>
    state.profile ? req.reply(state.profile) : req.continue(),
  );
}

describe('more than one manager (#620)', () => {
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark'])
      it(`${width}px ${theme}: someone else manages it, someone asked, a second manager, and removed`, () => {
        cy.viewport(width, 900);
        const state = {
          me: { state: 'managed_by_another', claimPending: false } as object,
        };
        managedSession(state);
        cy.visit(managedPath, {
          onBeforeLoad: (win) => setThemePreference(win, theme),
        });
        // A claimed profile reads /me only after the browser restores the session.
        cy.wait('@me');
        cy.contains('h2', 'You do not manage this profile').should(
          'be.visible',
        );
        cy.get('main').should(
          'contain.text',
          'Kijani Labs is managed by accounts whose claims a person at Lido Nation approved. If you also work for Kijani Labs, you can ask to manage it too: your claim is checked the same way, and no one loses access.',
        );
        cy.contains('main a', 'Claim this profile').should('not.exist');
        sectionLinks().should('have.length', 3);
        cy.injectAxe();
        motionSettled();
        cy.checkA11y('main', wcagAaScan);
        fitsAt(width);

        cy.then(() => {
          state.me = managerAnswer([amina, joseph], {
            claimWaitingSince: '2026-12-04T09:30:00.000Z',
            secondManager: {
              name: joseph.name,
              role: joseph.role,
              since: joseph.since,
            },
          });
        });
        cy.reload();
        cy.wait('@me');
        cy.get('[data-entity-manager-alert="asked"]')
          .should('be.visible')
          .and(
            'contain.text',
            'On 4 December 2026 another account sent a claim on Kijani Labs.',
          );
        cy.get('[data-entity-manager-alert="second"]')
          .should('be.visible')
          .and(
            'contain.text',
            'Joseph Mwangi, CTO, manages Kijani Labs with you from 5 December 2026.',
          );
        cy.contains('h2', 'Your claim was approved').should('be.visible');
        sectionLinks().should('have.length', 5);
        cy.injectAxe();
        motionSettled();
        cy.checkA11y('main', wcagAaScan);
        fitsAt(width);
        cy.screenshot(`entity-managers-alerts-${width}-${theme}`, {
          capture: 'viewport',
        });

        cy.then(() => {
          state.me = {
            state: 'no_longer_manager',
            claimPending: false,
            removedAt: '2026-12-05T10:00:00+00:00',
            reason: 'Raised in a dispute: Amina left Kijani Labs in November.',
          };
        });
        cy.reload();
        cy.wait('@me');
        cy.get('[data-entity-manager-alert="removed"]')
          .should('be.visible')
          .and(
            'contain.text',
            'Removed by Lido Nation on 5 December 2026. The reason, in the reviewer’s words: “Raised in a dispute: Amina left Kijani Labs in November.”',
          );
        cy.contains('h2', 'You do not manage this profile').should('not.exist');
        sectionLinks().should('have.length', 3);
        cy.injectAxe();
        motionSettled();
        cy.checkA11y('main', wcagAaScan);
        fitsAt(width);
      });

  for (const width of [375, 1280])
    it(`${width}px: with a second manager, Stop managing removes Edit details and Linked wallets without a reload`, () => {
      cy.viewport(width, 900);
      const state = { me: managerAnswer([amina, joseph]) as object };
      managedSession(state);
      cy.intercept(
        'POST',
        '**/entities/kijani-managed/managers/me/leave',
        (req) => {
          state.me = { state: 'managed_by_another', claimPending: false };
          req.reply({ claimId: approved.id, lastManager: false, managers: 1 });
        },
      ).as('leave');
      cy.visit(`${managedPath}/edit`);
      cy.wait('@me');
      cy.contains('h2', 'Who manages this profile').should('be.visible');
      cy.get('[data-entity-managers] li')
        .should('have.length', 2)
        .first()
        .should('contain.text', 'Amina Otieno (you)');
      cy.get('[data-entity-managers]').should(
        'not.contain.text',
        'You are the only manager',
      );
      cy.injectAxe();
      motionSettled();
      cy.checkA11y('main', wcagAaScan);
      fitsAt(width);
      cy.contains('button', 'Stop managing this profile').click();
      cy.get('[role="dialog"]')
        .should('be.visible')
        .and(
          'contain.text',
          'You lose Edit details and Linked wallets at once. Joseph Mwangi still manages Kijani Labs.',
        )
        .and(
          'contain.text',
          'A manager stopped managing the profile · By The entity',
        );
      cy.checkA11y('[role="dialog"]', wcagAaScan);
      cy.screenshot(`entity-managers-stop-${width}`, { capture: 'viewport' });
      cy.window().then((win) => {
        (win as unknown as { stillHere: boolean }).stillHere = true;
      });
      cy.get('[role="dialog"]').contains('button', 'Stop managing').click();
      cy.wait('@leave');
      cy.location('pathname').should('equal', managedPath);
      cy.contains('h2', 'You do not manage this profile').should('be.visible');
      sectionLinks().should('have.length', 3);
      cy.get('main form').should('not.exist');
      cy.contains('main', 'Claimed · wallet linked').should('be.visible');
      // No full page load happened.
      cy.window().its('stillHere').should('equal', true);
    });

  for (const width of [375, 1280])
    it(`${width}px: the last manager is warned; after it the profile is Not claimed, keeps its links and Is this you? returns`, () => {
      cy.viewport(width, 900);
      const state: { me: object; profile?: object } = {
        me: managerAnswer([amina]),
      };
      let notClaimed: object;
      managedSession(state);
      cy.request(
        `${Cypress.expose('backendUrl')}/entities/kijani-managed`,
      ).then(({ body }) => {
        notClaimed = {
          ...body,
          identity: {
            ...body.identity,
            status: {
              value: 'unclaimed',
              source: 'public_record',
              recordedOn: '2026-12-05',
            },
          },
        };
      });
      cy.intercept(
        'POST',
        '**/entities/kijani-managed/managers/me/leave',
        (req) => {
          state.me = { state: 'no_claim', claimPending: false };
          state.profile = notClaimed;
          req.reply({ claimId: approved.id, lastManager: true, managers: 0 });
        },
      ).as('leave');
      cy.visit(`${managedPath}/edit`);
      cy.wait('@me');
      cy.get('[data-entity-managers]').should(
        'contain.text',
        'You are the only manager. If you stop, the profile is not claimed.',
      );
      cy.contains('button', 'Stop managing this profile').click();
      cy.get('[role="dialog"]')
        .should('contain.text', 'Kijani Labs will have no manager')
        .and(
          'contain.text',
          'Its 2 wallet links stay in force until revoked, and anyone, you too, can claim it again.',
        )
        .and(
          'contain.text',
          'The last manager stopped managing the profile: it is not claimed · By The entity',
        );
      cy.injectAxe();
      cy.checkA11y('[role="dialog"]', wcagAaScan);
      cy.screenshot(`entity-managers-last-${width}`, { capture: 'viewport' });
      cy.get('[role="dialog"]').contains('button', 'Stop managing').click();
      cy.wait('@leave');
      cy.location('pathname').should('equal', managedPath);
      cy.contains('h2', 'Is this you?').should('be.visible');
      cy.contains(
        'main',
        'Not claimed since 5 December 2026: no account manages it. 2 wallets linked.',
      ).should('be.visible');
      cy.get('[data-entity-section="linked-wallets"] li').should(
        'have.length',
        2,
      );
      sectionLinks().should('have.length', 3);
      waitForReveal();
      motionSettled();
      cy.checkA11y('main', wcagAaScan);
      fitsAt(width);
    });
});
