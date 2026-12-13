import 'cypress-axe';
export {};
const section = '[data-home-activity]:visible';
const api = () => Cypress.expose('homeApi') as string;
const state = (mode: string) =>
  cy
    .request(`${api()}/__state?mode=${mode}`)
    .its('body.mode')
    .should('eq', mode);
const visit = (theme = 'light', timeOfDay = 'utc') =>
  cy.visit(`/en?journey=${Date.now()}`, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme, timeOfDay }),
      );
    },
  });
beforeEach(() => state('ready'));
for (const width of [320, 375, 768, 1280, 1536])
  for (const theme of ['light', 'dark']) {
    it(`shared entries reflow, contrast and sticky geometry at ${width}px ${theme}`, () => {
      cy.viewport(width, 900);
      visit(theme);
      cy.get(section).contains('Current epoch').should('exist');
      cy.get(`${section} [data-entry-id]`).should('have.length', 7);
      for (const [kind, token] of [
        ['vote', '--action-primary'],
        ['note', '--status-info'],
        ['delegation', '--status-success'],
      ]) {
        cy.get(`${section} [data-entry-id^="${kind}:"] [data-timeline-rail]`)
          .first()
          .then(($rail) => {
            const rail = $rail[0];
            const probe = rail.ownerDocument.createElement('span');
            probe.style.color = `var(${token})`;
            rail.append(probe);
            const expected = getComputedStyle(probe).color;
            expect(getComputedStyle(rail).borderInlineStartColor).to.eq(
              expected,
            );
            expect(getComputedStyle(rail, '::before').backgroundColor).to.eq(
              expected,
            );
            probe.remove();
          });
      }

      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width + 1),
      );
      cy.get(`${section} a[aria-label^="View "]`).each(($a) =>
        expect($a[0].getBoundingClientRect().height).to.be.at.least(44),
      );
      cy.get(`${section} [data-entry-id="vote:vote-a"] article a`).then(
        ($links) => {
          const rects = Array.from($links, (a) => a.getBoundingClientRect());
          for (const r of rects) expect(r.height).to.be.at.least(44);
          if (width === 320)
            expect(rects[1].top).to.be.at.least(rects[0].bottom);
        },
      );
      cy.get(`${section} a[aria-label="View Ada Lovelace (drep1alice)"]`)
        .first()
        .as('drep');
      cy.get('@drep')
        .should('have.css', 'text-decoration-line', 'none')
        .focus()
        .should('have.css', 'text-decoration-line', 'underline');
      cy.get('@drep').then(($a) =>
        expect(getComputedStyle($a[0]).outlineStyle).not.to.eq('none'),
      );
      cy.get(`${section} [data-timeline-epoch="594"]`).then(($epoch) => {
        cy.window().then((win) =>
          win.scrollTo({
            top: win.scrollY + $epoch[0].getBoundingClientRect().top + 200,
            behavior: 'instant',
          }),
        );
      });
      cy.get(`${section} [data-epoch-header]`)
        .first()
        .then(($h) =>
          expect(Math.abs($h[0].getBoundingClientRect().top)).to.be.at.most(1),
        );
      if (width === 1536)
        cy.get('.home-learning:visible').then(($side) =>
          expect(
            Math.abs($side[0].getBoundingClientRect().top - 24),
          ).to.be.at.most(1),
        );
      cy.get(`${section} [data-timeline-epoch="593"]`).then(($epoch) => {
        cy.window().then((win) =>
          win.scrollTo({
            top: win.scrollY + $epoch[0].getBoundingClientRect().top - 20,
            behavior: 'instant',
          }),
        );
      });
      cy.get(`${section} [data-epoch-header]`).then(($hs) => {
        const a = $hs[0].getBoundingClientRect(),
          b = $hs[1].getBoundingClientRect();
        expect(a.bottom).to.be.at.most(b.top + 1);
      });
      cy.get(`${section} [data-entry-id="note:old-0"] a`)
        .first()
        .focus()
        .then(($a) =>
          expect($a[0].getBoundingClientRect().top).to.be.at.least(64),
        );
      cy.injectAxe();
      cy.get(section).then(($section) => cy.checkA11y($section[0]));
      cy.get(section).scrollIntoView();
      cy.screenshot(`home-timeline-${width}-${theme}`, { capture: 'viewport' });
    });
  }
it('missing optional content, verified rationale and no-name identity', () => {
  visit();
  cy.get(section)
    .contains('Published rationale, verified by the rationale endpoint.')
    .should('exist');
  cy.get(`${section} [data-entry-id="vote:vote-b"]`).should(
    'not.contain',
    'Status unknown',
  );
  cy.get(
    `${section} a[aria-label="View No name provided (drep1nameless)"]`,
  ).should('contain', 'drep1nameless');
});
it('UTC and local time follow Preferences', () => {
  visit('light', 'utc');
  cy.get(section).should('contain', '09:00 UTC');
  visit('light', 'local');
  cy.window().then((win) => {
    const zone = win.Intl.DateTimeFormat().resolvedOptions().timeZone;
    const expected = new win.Intl.DateTimeFormat('en', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: zone,
      timeZoneName: 'short',
    }).format(new Date('2026-11-27T09:00:00Z'));
    cy.get(section).should('contain', expected);
  });
});
it('unknown chain epoch keeps entries but removes current marker', () => {
  state('stale');
  visit();
  cy.get(`${section} [data-entry-id]`).should('have.length', 7);
  cy.get(section).should('not.contain', 'Current epoch');
});
it('empty feed retains Pulse link', () => {
  state('empty');
  visit();
  cy.get(section).contains('No recent activity').should('exist');
  cy.get(section)
    .contains('a', 'See all activity')
    .should('have.attr', 'href', '/en/cardano-governance-pulse');
});
it('failed seed and client request do not break Home; retry focuses heading', () => {
  state('failed');
  visit();
  cy.get(section)
    .contains('We could not load recent activity', { timeout: 30000 })
    .should('exist');
  cy.get('input[name=s]').should('be.enabled');
  state('ready');
  cy.get(section).contains('button', 'Try again').click();
  cy.get(`${section} [data-entry-id]`).should('have.length', 7);
  cy.get('#home-recent').should('be.focused');
});

it('loading mirrors one epoch and three cards, then settles', () => {
  state('loading');
  visit();
  cy.get(`${section} [data-activity-skeleton]`).should('have.length', 3);
  cy.get(`${section} [data-epoch-skeleton]`).should('have.length', 1);
  cy.get(section).contains('Loading recent activity').should('exist');
  cy.get(`${section} [data-entry-id]`, { timeout: 15000 }).should(
    'have.length',
    7,
  );
});
it('Tab follows source-order links and keeps the focused item below its sticky header', () => {
  visit();
  cy.get(`${section} a[aria-label="View Ada Lovelace (drep1alice)"]`)
    .first()
    .focus();
  cy.get(
    `${section} a:visible, ${section} button:visible, ${section} [tabindex="0"]:visible`,
  ).then(($links) => {
    const first = $links
      .toArray()
      .findIndex((a) => a === a.ownerDocument.activeElement);
    for (let i = first + 1; i < $links.length; i++) {
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.focused().then(($el) => expect($el[0]).to.eq($links[i]));
    }
  });
});
