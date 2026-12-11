import {
  timelineFixturePage,
  timelineFiguresFixture,
} from '../../src/tests/fixtures/timeline';
const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const feed = () => cy.get('[data-timeline-hydrated="true"]');
const route = `/en/dreps/${id}/timeline?cursor=unreadable`;

for (const width of [375, 1280]) {
  describe(`Timeline states at ${width}px`, () => {
    beforeEach(() => {
      cy.viewport(width, 900);
      cy.intercept(
        { pathname: /\/activity\/figures$/ },
        timelineFiguresFixture,
      );
    });
    it('shows list-shaped loading, then a tab-local failure, and recovers to latest', () => {
      cy.intercept(
        { pathname: /\/activity$/ },
        { statusCode: 400, body: {}, delay: 1500 },
      ).as('failed');
      cy.visit(route);
      feed().find('[data-skeleton]').should('exist');
      feed().find('aside').should('not.exist');
      cy.wait('@failed');
      feed()
        .contains('h3', 'The timeline could not be loaded.')
        .should('be.visible');
      feed().find('[data-skeleton]').should('not.exist');
      cy.contains('a', 'Votes').should('exist');
      cy.intercept({ pathname: /\/activity$/ }, timelineFixturePage());
      feed().contains('button', 'Back to latest').click();
      feed().find('[data-entry-id="vote-594"]').should('exist');
      cy.location('search').should('not.include', 'unreadable');
    });
    it('distinguishes empty history and unmatched filters without figures or automatic pagination', () => {
      const empty = {
        ...timelineFixturePage(),
        hasActivity: false,
        matchingEventCount: 0,
        epochs: [{ epochNo: 594, items: [] }],
      };
      cy.intercept({ pathname: /\/activity$/ }, empty);
      cy.visit(route);
      feed().contains('h3', 'No activity yet.').should('be.visible');
      feed().find('aside').should('not.exist');
      feed()
        .contains('Older activity loads as you scroll.')
        .should('not.exist');
      cy.intercept(
        { pathname: /\/activity$/ },
        { ...empty, hasActivity: true },
      );
      feed().contains('button', 'Votes').click();
      feed()
        .contains('h3', 'Nothing matches these filters.')
        .should('be.visible');
      cy.intercept({ pathname: /\/activity$/ }, timelineFixturePage());
      feed().contains('button', 'Show all activity').click();
      feed().find('[data-entry-id="vote-594"]').should('exist');
      cy.location('search').should('not.include', 'category=');
    });
    it('keeps stale entries, one details warning and independent failed figures, including in dark', () => {
      const page = timelineFixturePage();
      page.updatedAt = '2000-01-01T00:00:00Z';
      page.epochs = page.epochs.map((epoch) => ({
        ...epoch,
        items: epoch.items.map((item) =>
          item.type === 'voting_activity'
            ? { ...item, proposal: { txHash: 'a'.repeat(64) } }
            : item,
        ),
      }));
      cy.intercept({ pathname: /\/activity$/ }, page);
      cy.intercept(
        { pathname: /\/activity\/figures$/ },
        { statusCode: 500, body: {} },
      );
      cy.visit(route);
      cy.document().then((doc) => {
        doc.documentElement.dataset.theme = 'dark';
      });
      feed().contains('This timeline may be out of date.').should('be.visible');
      feed().contains('Details missing').should('have.length', 1);
      feed().find('[data-entry-id="vote-594"]').should('exist');
      feed().contains('The figures could not be loaded.').should('exist');
      feed().contains('Reading this timeline').should('exist');
      feed().contains('button', 'Pause loading').click();
      cy.intercept(
        { pathname: /\/activity\/figures$/ },
        {
          ...timelineFiguresFixture,
          summary: {
            ...timelineFiguresFixture.summary,
            votes: { ...timelineFiguresFixture.summary.votes, total: 1338 },
            delegationChanges: {
              ...timelineFiguresFixture.summary.delegationChanges,
              joined: 12345,
              left: 54321,
            },
          },
        },
      );
      feed().find('aside').contains('button', 'Try again').click();
      feed()
        .find('[data-timeline-figures]')
        .should('not.contain', 'The figures could not be loaded.');
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width + 1),
      );
    });
  });
}
