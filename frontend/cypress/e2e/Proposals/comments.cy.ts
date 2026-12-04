const baseComment = (
  id: number,
  content: string,
  parent: string | null = null,
) => ({
  id,
  attributes: {
    comment_text: content,
    comment_parent_id: parent,
    user_govtool_username: 'ada',
    createdAt: '2026-12-03T19:00:00Z',
    uploads: [],
  },
});
const eligibility = {
  canComment: true,
  canRespond: false,
  canChange: false,
  canWithdraw: false,
  reason: 'not_a_drep',
  reasonText: null,
  drepId: null,
  drepName: null,
  votingPowerAda: null,
  response: null,
  network: 'preview',
  publishedTo: 'GovTool',
  pollId: '2',
  signing: { stakeKey: 'stake_reader', drepId: null },
};
const scope = '[data-comments-fixture]';
describe('Proposal comments', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/epochs/latest/parameters', { epoch: 594 });
    cy.intercept('GET', '**/misc/epochs/first', {
      no: 0,
      start_time: 1506203091,
    });
    cy.intercept('POST', '**/auth/logout', {});
    cy.intercept('GET', '**/auth/session', {
      stakeKey: 'stake_reader',
      loginMethod: 'hot_wallet',
      expiresAt: '2030-01-01T00:00:00Z',
    });
    cy.intercept('GET', '**/auth/govtool/status', {
      authenticated: true,
      staySignedIn: true,
      user: { govtool_username: 'ada' },
    });
    cy.intercept('GET', '**/actions-proposals/*/eligibility', eligibility);
    cy.intercept('GET', '**/actions-proposals/*/comments', {
      data: [
        baseComment(1, 'Existing comment'),
        baseComment(2, 'Existing reply', '1'),
      ],
      meta: { pagination: { total: 2 } },
    });
  });
  for (const [width, theme] of [
    [375, 'light'],
    [1280, 'dark'],
  ] as const) {
    it(`publishes, retries unchanged source and flattens replies at ${width}px ${theme}`, () => {
      cy.viewport(width, 900);
      cy.visit('/en/dev/proposal-comments');
      cy.get('html').invoke('attr', 'data-theme', theme);
      cy.get(`${scope} textarea`)
        .should('be.visible')
        .type('## My heading\n#### Smaller\n\n**A draft**', {
          parseSpecialCharSequences: false,
        });
      cy.get(scope)
        .contains('Published to GovTool as @ada, on Preview.')
        .should('be.visible');
      cy.get(scope).contains('button', 'Preview').click();
      cy.get(`${scope} h4`).should('have.text', 'My heading');
      cy.get(`${scope} h5`).should('have.text', 'Smaller');
      cy.get(scope).contains('button', 'Edit comment').click();
      let received: string;
      cy.intercept('POST', '**/actions-proposals/*/comments', (request) => {
        received = request.body.data.comment_text;
        request.reply({ statusCode: 500, body: {} });
      }).as('failed');
      cy.get(scope).contains('button', 'Publish comment').click();
      cy.wait('@failed');
      cy.get(scope).contains('Comment not published.').should('be.visible');
      cy.get(`${scope} textarea`).should('contain.value', 'A draft');
      cy.intercept('POST', '**/actions-proposals/*/comments', (request) => {
        expect(request.body).to.deep.equal({
          data: { comment_text: received },
        });
        request.reply({ data: baseComment(3, received) });
      }).as('publish');
      cy.get(scope).contains('button', 'Try again').click();
      cy.wait('@publish');
      cy.get(scope).contains('Comment published.').should('be.visible');
      cy.get(scope).contains('[data-comment-id="2"] button', 'Reply').click();
      cy.get(`${scope} textarea`).first().type('A flattened reply');
      cy.intercept('POST', '**/actions-proposals/*/comments', (request) => {
        expect(request.body).to.deep.equal({
          data: { comment_text: 'A flattened reply', comment_parent_id: '1' },
        });
        request.reply({ data: baseComment(4, 'A flattened reply', '1') });
      }).as('reply');
      cy.get(scope).contains('button', 'Publish comment').click();
      cy.wait('@reply');
      cy.get(scope).contains('A flattened reply').should('be.visible');
      cy.get(`${scope} ol ol ol`).should('not.exist');
      cy.get(scope).then(($el) => {
        expect($el[0].scrollWidth).to.be.at.most($el[0].clientWidth + 1);
      });
      cy.screenshot(`388-comments-${width}-${theme}`, { capture: 'viewport' });
    });
  }
});
