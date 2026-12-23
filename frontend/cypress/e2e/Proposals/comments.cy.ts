import 'cypress-axe';
import {
  fixtureStake,
  setThemePreference,
  stubAccountReads,
} from '../../support/accountFixtures';
import { signedOutEligibility } from '../../support/proposalStubs';
import { formattedView, markdownView } from '../../support/markdownEditor';

const path = '/en/cardano-governance-proposals/20';
const comment = (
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
const signedIn = {
  ...signedOutEligibility,
  canComment: true,
  reason: 'not_a_drep',
  pollId: '2',
  signing: { stakeKey: fixtureStake, drepId: null },
};
// User content: headings, a nested list, raw HTML and an image on another host.
const authored = [
  '# Top heading',
  '## Second heading',
  '### Third heading',
  '- outer',
  '  - inner',
  '<em data-raw-html>raw</em>',
  '![remote](https://images.example.org/tracker.png)',
].join('\n\n');

function setup(eligibility: object, session: boolean) {
  cy.intercept('GET', '**/actions-proposals/freshness?*', { stale: false });
  cy.intercept('GET', '**/metrics/catalyst-proposals/*', {
    proposals: 4,
    funded_proposals: 2,
    completed_proposals: 1,
  });
  cy.intercept('GET', '**/actions-proposals/20/poll/tally', {
    statusCode: 404,
    body: {},
  });
  cy.intercept('GET', '**/actions-proposals/20/eligibility', eligibility).as(
    'eligibility',
  );
  cy.intercept('GET', '**/actions-proposals/20/comments', {
    data: [comment(1, authored), comment(2, 'Existing reply', '1')],
    meta: { pagination: { total: 2 } },
  });
  if (!session) return;
  stubAccountReads();
  cy.intercept('GET', '**/auth/oauth/providers*', []);
  cy.intercept('GET', '**/auth/session', {
    stakeKey: fixtureStake,
    loginMethod: 'cardano_signer',
    expiresAt: '2099-01-01T00:00:00.000Z',
  });
  cy.intercept('GET', '**/auth/govtool/status', {
    authenticated: true,
    staySignedIn: true,
    user: { govtool_username: 'ada' },
  });
}
function visit(theme = 'light') {
  cy.visit(path, { onBeforeLoad: (win) => setThemePreference(win, theme) });
  cy.wait('@eligibility');
}
/** The session and GovTool identity have settled, so the box will not remount. */
function signedInComposer() {
  cy.contains('Published to GovTool as @ada, on Preview.').should('be.visible');
}
/** Sets a controlled textarea without typing every character. */
function fill(selector: string, value: string) {
  cy.get(selector).then(($field) => {
    const field = $field[0] as HTMLTextAreaElement;
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('Proposal comments on the built proposal page (#388, #390)', () => {
  it('renders user Markdown below the page outline and never loads a remote image or raw HTML', () => {
    setup(signedOutEligibility, false);
    visit();
    cy.contains('h2', 'Comments (2)').should('be.visible');
    cy.get('main h1').should('have.length', 1);
    cy.contains('h4', 'Top heading').should('exist');
    cy.contains('h5', 'Second heading').should('exist');
    cy.contains('h6', 'Third heading').should('exist');
    cy.contains('li', 'inner').parents('li').should('contain', 'outer');
    cy.get('[data-raw-html]').should('not.exist');
    cy.get('img[src*="images.example.org"]').should('not.exist');
    cy.contains('Existing reply').should('be.visible');
  });

  it('offers no comment box without a session and only a sign-in entry', () => {
    let writes = 0;
    cy.intercept('POST', '**/actions-proposals/20/comments', (request) => {
      writes++;
      request.reply({ statusCode: 500, body: {} });
    });
    setup(signedOutEligibility, false);
    visit();
    cy.contains('button', 'Sign in to comment').should('be.visible');
    cy.get('[data-editor-text]').should('not.exist');
    cy.contains('button', 'Publish comment').should('not.exist');
    cy.then(() => expect(writes).to.equal(0));
  });

  for (const [width, theme] of [
    [375, 'light'],
    [1280, 'dark'],
  ] as const) {
    it(`publishes, retries unchanged source and flattens replies at ${width}px ${theme}`, () => {
      cy.viewport(width, 900);
      setup(signedIn, true);
      visit(theme);
      signedInComposer();
      markdownView('form[aria-label="Write a comment"]')
        .should('be.visible')
        .type('## My heading\n#### Smaller\n\n**A draft**', {
          parseSpecialCharSequences: false,
        });
      // The identity, network and permanence are stated before the button.
      cy.document().then((doc) => {
        const disclosure = [...doc.querySelectorAll('main p')].find((p) =>
          p.textContent?.includes('Published to GovTool as @ada'),
        );
        const button = [...doc.querySelectorAll('main button')].find((b) =>
          b.textContent?.includes('Publish comment'),
        );
        expect(disclosure, 'disclosure').to.exist;
        expect(button, 'button').to.exist;
        expect(
          disclosure!.compareDocumentPosition(button!) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).to.be.greaterThan(0);
      });
      cy.contains('It cannot be edited or removed from 1694.io.').should(
        'be.visible',
      );
      cy.contains(/\d+\s*\/\s*50,?000/).should('not.exist');
      cy.contains('button', 'Preview').click();
      cy.get('[aria-label="Comment preview"] h4').should(
        'have.text',
        'My heading',
      );
      cy.get('[aria-label="Comment preview"] h5').should(
        'have.text',
        'Smaller',
      );
      cy.contains('button', 'Edit comment').click();
      let received = '';
      cy.intercept('POST', '**/actions-proposals/20/comments', (request) => {
        received = request.body.data.comment_text;
        request.reply({ statusCode: 500, body: {} });
      }).as('failed');
      cy.contains('button', 'Publish comment').click();
      cy.wait('@failed');
      cy.contains('Comment not published.').should('be.visible');
      cy.get('textarea').first().should('contain.value', 'A draft');
      cy.intercept('POST', '**/actions-proposals/20/comments', (request) => {
        expect(request.body).to.deep.equal({
          data: { comment_text: received },
        });
        request.reply({ data: comment(3, received) });
      }).as('publish');
      cy.contains('button', 'Try again').click();
      cy.wait('@publish');
      cy.contains('Comment published.').should('be.visible');
      cy.contains('[data-comment-id="2"] button', 'Reply').click();
      // The reply opens in the Markdown view the comment was written in.
      cy.get('form[aria-label="Write a reply"]')
        .contains('button', 'Show formatting')
        .click();
      formattedView('form[aria-label="Write a reply"]').type(
        'A flattened reply',
      );
      cy.intercept('POST', '**/actions-proposals/20/comments', (request) => {
        expect(request.body).to.deep.equal({
          data: { comment_text: 'A flattened reply', comment_parent_id: '1' },
        });
        request.reply({ data: comment(4, 'A flattened reply', '1') });
      }).as('reply');
      cy.get('form[aria-label="Write a reply"]')
        .contains('button', 'Publish comment')
        .click();
      cy.wait('@reply');
      cy.contains('A flattened reply').should('be.visible');
      cy.get('[data-slot="proposal-comments"] ol ol ol').should('not.exist');
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
      cy.screenshot(`390-comments-${width}-${theme}`, { capture: 'viewport' });
    });
  }

  it('refuses a 50,001-character comment before sending and keeps the text', () => {
    let writes = 0;
    cy.intercept('POST', '**/actions-proposals/20/comments', (request) => {
      writes++;
      request.reply({ statusCode: 500, body: {} });
    });
    setup(signedIn, true);
    visit();
    signedInComposer();
    const long = 'a'.repeat(50_001);
    markdownView('form[aria-label="Write a comment"]').should('be.visible');
    fill('form[aria-label="Write a comment"] textarea', long);
    cy.contains('button', 'Publish comment').click();
    cy.contains('A comment cannot exceed 50,000 characters.').should(
      'be.visible',
    );
    cy.get('form[aria-label="Write a comment"] textarea')
      .should('have.attr', 'aria-invalid', 'true')
      .invoke('val')
      .should('have.length', 50_001);
    cy.then(() => expect(writes).to.equal(0));
    cy.injectAxe();
    // Spec 09 section 15.3: user Markdown starts at h4, so the skip from the
    // Comments h2 is allowed inside user content only.
    cy.checkA11y('[data-slot="proposal-comments"]', {
      rules: { 'heading-order': { enabled: false } },
    });
  });
});
