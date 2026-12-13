import { timelineFiguresFixture } from '../../src/tests/fixtures/timeline';
const activeFeed = '[data-timeline-hydrated="true"]:visible';
const feed = () => cy.get(activeFeed).should('have.length', 1);
const profile = () =>
  `/en/dreps/drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w/timeline`;
function open(cursor?: number) {
  cy.visit(`${profile()}${cursor === undefined ? '' : `?cursor=${cursor}`}`);
  feed().should('exist');
  feed().find('[data-entry-id]').should('have.length.greaterThan', 5);
  if (cursor === 588) {
    feed().find('[data-timeline-sentinel="newer"]').scrollIntoView();
    feed().find('[data-timeline-epoch="590"]').should('exist');
  }
}
function loadOlder() {
  feed().find('[data-timeline-sentinel="older"]').scrollIntoView();
}

describe('Production Timeline route', () => {
  for (const theme of ['light', 'dark']) {
    it(`uses shared activity rail and marker colors in ${theme} mode`, () => {
      cy.visit(`${profile()}?cursor=588`, {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, theme, timeOfDay: 'utc' }),
          );
        },
      });
      for (const [id, border, marker = border] of [
        ['vote', '--action-primary'],
        ['note', '--status-info'],
        ['bundle', '--accent-text'],
        ['change', '--status-success'],
        ['profile', '--border-control', '--text-secondary'],
      ]) {
        feed()
          .find(`[data-entry-id="${id}-588"] [data-timeline-rail]`)
          .should(($rail) => {
            const rail = $rail[0];
            const doc = rail.ownerDocument;
            const style = (element: Element, pseudo?: string) =>
              doc.defaultView!.getComputedStyle(element, pseudo);
            const probe = doc.createElement('span');
            probe.style.color = `var(${border})`;
            probe.style.backgroundColor = `var(${marker})`;
            rail.append(probe);
            const expectedBorder = style(probe).color;
            const expectedMarker = style(probe).backgroundColor;
            probe.remove();
            expect(style(rail).borderInlineStartColor).to.eq(expectedBorder);
            expect(style(rail, '::before').backgroundColor).to.eq(
              expectedMarker,
            );
          });
      }
    });
  }
  it('opens server seed at a shared heading and loads both ways without growing history or moving focused entry', () => {
    cy.viewport(1280, 900);
    cy.visit('/en');
    open(588);
    feed().find('[data-timeline-epoch="588"] h3').should('be.focused');
    feed().contains('button', 'Back to latest').should('be.visible');
    cy.window().then((win) => {
      const initial = win.history.length;
      cy.wrap(initial).as('historyLength');
    });
    feed().find('[data-timeline-sentinel="newer"]').scrollIntoView();
    feed().find('[data-timeline-epoch="592"]').should('exist');
    feed().find('[data-timeline-sentinel="newer"]').scrollIntoView();
    feed().find('[data-timeline-epoch="594"]').should('exist');
    feed().find('[data-timeline-epoch="588"] h3').should('be.focused');
    loadOlder();
    feed().find('[data-timeline-epoch="586"]').should('exist');
    loadOlder();
    feed().find('[data-timeline-epoch="584"]').should('exist');
    loadOlder();
    feed().find('[data-timeline-epoch="582"]').should('exist');
    feed()
      .find('[data-entry-id]')
      .then((nodes) =>
        expect(
          new Set([...nodes].map((node) => node.getAttribute('data-entry-id')))
            .size,
        ).to.eq(nodes.length),
      );
    feed().find('[data-timeline-epoch="584"]').scrollIntoView();
    cy.location('search').should('include', 'cursor=584');
    cy.get('@historyLength').then((count) =>
      cy.window().its('history.length').should('eq', count),
    );
    cy.go('back');
    cy.location('pathname').should('eq', '/en');
  });
  it('retains the list after either paging failure and retries at that end without losing focus', () => {
    cy.intercept(
      { pathname: /\/activity$/, query: { loadDirection: 'older' } },
      { statusCode: 500, body: {} },
    ).as('olderFailure');
    open(588);
    loadOlder();
    cy.wait('@olderFailure');
    feed().contains('Older activity could not be loaded.').should('be.visible');
    feed().find('[data-timeline-epoch="588"]').should('exist');
    cy.intercept(
      { pathname: /\/activity$/, query: { loadDirection: 'older' } },
      (req) => req.continue(),
    ).as('retryOlder');
    feed().contains('button', 'Try again').click();
    cy.wait('@retryOlder');
    feed().find('[data-timeline-epoch="586"]').should('exist');
    cy.focused().should('have.attr', 'tabindex', '-1');
  });
  it('URL chips reset position and last off restores all; Reading is closed and works with keyboard; footer is reachable', () => {
    open(588);
    feed().contains('button', 'Pause loading').click();
    feed()
      .contains('button', 'Reading this timeline')
      .should('have.attr', 'aria-expanded', 'false')
      .focus()
      .type('{enter}')
      .should('have.attr', 'aria-expanded', 'true')
      .type(' ')
      .should('have.attr', 'aria-expanded', 'false');
    feed()
      .contains('button', 'Votes')
      .click()
      .should('have.attr', 'aria-pressed', 'false');
    cy.location('search').should('not.include', 'cursor=');
    feed().contains('button', 'Delegations').click();
    cy.location('search').should('include', 'category=n');
    feed().contains('button', 'Notes').click();
    cy.location('search').should('not.include', 'category=');
    feed()
      .contains('button', 'Votes')
      .should('have.attr', 'aria-pressed', 'true');
    feed()
      .contains('button', 'Delegations')
      .should('have.attr', 'aria-pressed', 'true');
    feed()
      .contains('button', 'Notes')
      .should('have.attr', 'aria-pressed', 'true');
    feed()
      .find('[role="status"]')
      .should('contain', 'All three kinds are shown again.');
    feed().contains('button', 'Skip to footer').click();
    cy.focused().should('match', 'footer');
  });
  it('figures may stall or fail without delaying entries and retry is local', () => {
    let calls = 0;
    cy.intercept('GET', '**/activity/figures', (req) => {
      calls++;
      req.reply({ statusCode: 503, body: {} });
    }).as('figuresFailure');
    open();
    feed().contains('The figures could not be loaded.').should('be.visible');
    feed().contains('Public note in epoch 594').should('exist');
    feed().contains('button', 'Try again').click();
    cy.wait('@figuresFailure');
    cy.then(() => expect(calls).to.be.greaterThan(1));
  });
  it('a newer-page failure keeps the opened epoch and recovers at its own end', () => {
    cy.intercept(
      { pathname: /\/activity$/, query: { loadDirection: 'newer' } },
      { statusCode: 500, body: {} },
    ).as('newerFailure');
    cy.visit(`${profile()}?cursor=588`);
    feed().should('exist');
    feed().find('[data-timeline-sentinel="newer"]').scrollIntoView();
    cy.wait('@newerFailure');
    feed().contains('Newer activity could not be loaded.').should('be.visible');
    feed().find('[data-timeline-epoch="588"] h3').should('exist');
    cy.intercept(
      { pathname: /\/activity$/, query: { loadDirection: 'newer' } },
      (req) => req.continue(),
    ).as('retryNewer');
    feed().contains('button', 'Try again').click();
    cy.wait('@retryNewer');
    feed().find('[data-timeline-epoch="590"]').should('exist');
  });
  it('unknown shared epoch opens and explains the nearest later heading', () => {
    cy.visit(`${profile()}?cursor=579`);
    feed().should('exist');
    feed()
      .contains(
        'Epoch 579 has no record here. Opened epoch 580, the nearest later epoch available.',
      )
      .should('exist');
    feed().find('[data-timeline-epoch="580"] h3').should('be.focused');
  });
  it('automatic options hide non-delegation entries, chips and vote figures and use the option start line', () => {
    cy.visit('/en/dreps/drep_always_abstain/timeline?cursor=571');
    feed().should('exist');
    feed().contains('button', 'Pause loading').click();
    feed().contains('button', 'Votes').should('not.exist');
    feed()
      .contains('Note · written by the DRep, not on chain')
      .should('not.exist');
    feed().contains('Vote · on chain').should('not.exist');
    feed().contains('Profile · on chain').should('not.exist');
    feed().contains('h4', 'Votes cast').should('not.exist');
    feed().contains('h4', 'Delegation changes').should('exist');
    feed()
      .contains(
        'Start of the record. The first delegation to Always abstain was in epoch 570.',
      )
      .should('exist');
  });
  for (const width of [1280, 375])
    it(`stalled figures do not gate pagination or shift their panel at ${width}px`, () => {
      cy.viewport(width, 900);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      cy.intercept('GET', '**/activity/figures', async (req) => {
        await gate;
        req.reply(timelineFiguresFixture);
      }).as('figuresGate');
      open();
      feed().contains('Loading figures…').should('be.visible');
      feed()
        .find('[data-timeline-figures]')
        .then((node) =>
          cy.wrap(node[0].getBoundingClientRect().height).as('panelHeight'),
        );
      loadOlder();
      feed().find('[data-timeline-epoch="592"]').should('exist');
      cy.then(() => release());
      cy.wait('@figuresGate');
      feed().contains('h4', 'Votes cast').should('exist');
      cy.get('@panelHeight').then((height) =>
        cy
          .get('[data-timeline-figures]')
          .then((node) =>
            expect(node[0].getBoundingClientRect().height).to.eq(height),
          ),
      );
    });
  it('side column fits short windows, returns upward and cannot overlap the footer', () => {
    cy.viewport(1280, 600);
    open();
    feed().contains('button', 'Pause loading').click();
    feed().find('[data-timeline-epoch="593"]').scrollIntoView();
    feed()
      .find('aside[aria-label="Activity in numbers"]')
      .should((node) => {
        const rect = node[0].getBoundingClientRect();
        expect(rect.bottom).to.be.at.most(577);
      });
    cy.window().then((win) => win.scrollBy({ top: -250, behavior: 'instant' }));
    feed()
      .find('aside[aria-label="Activity in numbers"]')
      .should((node) =>
        expect(node[0].getBoundingClientRect().top).to.be.greaterThan(-800),
      );
    cy.get('footer').scrollIntoView();
    feed()
      .find('aside[aria-label="Activity in numbers"]')
      .then((node) =>
        cy
          .get('footer')
          .then((footer) =>
            expect(node[0].getBoundingClientRect().bottom).to.be.at.most(
              footer[0].getBoundingClientRect().top + 1,
            ),
          ),
      );
  });
  it('the copied viewport address reopens with its own heading focused', () => {
    open(588);
    feed().contains('button', 'Pause loading').click();
    feed().find('[data-timeline-epoch="587"]').scrollIntoView();
    cy.location('search').should('include', 'cursor=587');
    cy.location('href').then((url) => cy.visit(url));
    feed().should('exist');
    feed().find('[data-timeline-epoch="587"] h3').should('be.focused');
  });
  it('prepending preserves the visible entry position with native anchoring disabled', () => {
    open(588);
    cy.intercept(
      { pathname: /\/activity$/, query: { loadDirection: 'newer' } },
      (req) =>
        req.continue((res) => {
          res.setDelay(300);
        }),
    ).as('anchoredNewer');
    feed().find('[data-timeline-sentinel="newer"]').scrollIntoView();
    feed()
      .find('[data-entry-id="vote-590"]')
      .then((node) =>
        cy.wrap(node[0].getBoundingClientRect().top).as('anchorTop'),
      );
    cy.wait('@anchoredNewer');
    feed().find('[data-timeline-epoch="592"]').should('exist');
    cy.get('@anchorTop').then((top) =>
      cy
        .get('[data-entry-id="vote-590"]')
        .should((node) =>
          expect(
            Math.abs(node[0].getBoundingClientRect().top - Number(top)),
          ).to.be.at.most(2),
        ),
    );
  });
});
