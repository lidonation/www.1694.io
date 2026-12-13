import 'cypress-axe';
const voterId = 'drep1jnmmkfwpta0yuwjchw0gu6csh75vy62088egy9n67d0zc7sn83m';
const author = { drepId: 7, voterId };
const path = (note: number) =>
  `/en/dreps/drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w/notes/${note}`;
describe('Note detail', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/dreps/*/voter', {
      view: voterId,
      drep_id: 7,
      drep_name: 'Ada Lovelace',
    });
    for (const id of [3, 6, 999]) {
      cy.intercept('GET', `**/notes/${id}/single`, {
        statusCode: 404,
        body: {},
      });
    }
    cy.intercept('GET', '**/notes/2/single', {
      status: 'for_delegators',
      author,
      title: 'RESTRICTED_TITLE_SENTINEL',
      content: 'RESTRICTED_BODY_SENTINEL',
    });
    cy.intercept('GET', '**/notes/4/single', { statusCode: 503, body: {} });
    cy.intercept('GET', '**/notes/5/single', {
      id: 5,
      author,
      title:
        'A long title that takes several lines on a phone and stays entirely readable without clipping any of the author’s words',
      content: `## First heading\n\nOriginal text.\n\n${'x'.repeat(200)}\n\n#### Second heading\n\n- one\n  - two`,
      createdAt: '2026-11-20T00:00:00.000Z',
      editedAt: '2026-11-21T00:00:00.000Z',
      visibility: 'everyone',
      tag: ['Governance'],
      links: [{ text: 'Source document', url: 'https://example.org/report' }],
    });
    cy.intercept('GET', '**/comments/5/note?*', { comments: [] });
    cy.intercept('GET', '**/reactions/5/note', []);
  });
  for (const width of [1280, 768, 375]) {
    it(`keeps reading order, breadcrumbs, mobile title and long text in bounds at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.visit(path(5));
      cy.get('[data-note-detail] h1').should('have.length', 1);
      if (width === 375)
        cy.get('[data-note-detail] h1').should('have.css', 'font-size', '28px');
      cy.get('[data-note-detail] [aria-label="Breadcrumb"]').should(
        width < 768 ? 'not.be.visible' : 'be.visible',
      );
      cy.get('[data-note-detail] h4').should('contain.text', 'First heading');
      cy.get('[data-note-detail] h5').should('contain.text', 'Second heading');
      cy.get('[data-note-detail] article').then(($el) =>
        expect($el[0].getBoundingClientRect().width).at.most(720),
      );
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).at.most(width),
      );
      cy.contains('[data-note-detail] p', 'example.org').should('be.visible');
      cy.get('[data-note-detail]').screenshot(`note-${width}-light`);
      cy.document().then((doc) =>
        doc.documentElement.setAttribute('data-theme', 'dark'),
      );
      cy.get('[data-note-detail]').screenshot(`note-${width}-dark`);
      cy.injectAxe();
      cy.checkA11y('[data-note-detail]', {
        includedImpacts: ['critical', 'serious'],
      });
    });
  }
  it('shows only the safe gate, and opens sign-in without leaving the same address', () => {
    cy.visit(path(2));
    cy.contains('h1', 'This note is for delegators.').should('be.visible');
    cy.get('body')
      .should('not.contain.text', 'RESTRICTED_TITLE_SENTINEL')
      .and('not.contain.text', 'RESTRICTED_BODY_SENTINEL');
    cy.title().should('eq', 'Note | 1694.io');
    cy.contains('[data-note-detail] button', 'Sign in').click();
    cy.location('pathname').should('eq', path(2));
    cy.get('[role="dialog"]').should('be.visible');
  });
  it('keeps All notes available during service failure and offers retry', () => {
    cy.visit(path(4));
    cy.contains('h1', 'We could not load this note.').should('be.visible');
    cy.contains('[data-note-detail] button', 'Try again').click();
    cy.contains('h1', 'We could not load this note.').should('be.visible');
    cy.get('[data-note-detail] a')
      .filter('[href$="/notes"]')
      .should('have.length.at.least', 1);
  });
  it('private, deleted and unknown IDs use the same message', () => {
    for (const id of [3, 6, 999]) {
      cy.visit(path(id));
      cy.contains('h1', 'This note is not available.').should('be.visible');
      cy.contains(
        'It may have been deleted, it may not be shared with you, or the address may be wrong.',
      ).should('be.visible');
      cy.title().should('eq', 'Note | 1694.io');
    }
  });
});
