import { headingViolations } from '../../support/headingHierarchy';

const drep = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const outside = 'https://markdown-image.example.invalid/chart.png';
const reference = 'https://reference.example.invalid/report.pdf?edition=2';

it('renders stored notes and responses as safe source, with h4-h6 headings and no foreign image requests', () => {
  const backend = Cypress.expose('backendUrl') as string;
  const legacy = `${backend}/attachments/restricted.png`;
  const unsafe = `<script>window.__notesXss = true</script>\n\n<img src="${outside}" onerror="window.__notesXss = true">\n\n<iframe src="${outside}"></iframe>\n\n[unsafe](javascript:alert(1))`;
  const noteSource = `# Published decision\n\n## Record\n\n### Evidence\n\n[Reference](${reference})\n\n![outside](${outside})\n\n${unsafe}`;
  const responseSource = `# A response\n\n## Detail\n\n### More\n\n**Agreed.**\n\n![restricted](${legacy})\n\n${unsafe}`;
  cy.intercept('GET', '**/dreps/*/voter', {
    view: drep,
    drep_id: 7,
    drep_name: 'Ada Lovelace',
  });
  cy.intercept('GET', outside, { statusCode: 404 }).as('outsideImage');
  cy.intercept('GET', legacy, { statusCode: 404 }).as('restrictedImage');
  cy.intercept('GET', `${backend}/auth/session`, { statusCode: 401, body: {} });
  cy.intercept('GET', `${backend}/notes/1/single`, {
    id: 1,
    title: 'Stored note',
    content: noteSource,
    author: { drepId: 7, voterId: drep },
    visibility: 'everyone',
    createdAt: '2026-11-20T10:00:00.000Z',
    tag: [],
    links: [],
    uploads: [],
  }).as('noteRead');
  cy.intercept('GET', `${backend}/reactions/1/note`, []);
  cy.intercept('GET', `${backend}/comments/1/note?*`, {
    comments: [
      {
        id: 2,
        parentId: 1,
        parentEntity: 'note',
        voter: 'stake_test1fixture',
        createdAt: '2026-11-21T10:00:00.000Z',
        content: responseSource,
        uploads: [],
        comments: [],
        reactions: [],
        identity: { isAuthor: false, claimedProfile: null },
      },
    ],
    total: 1,
    nextOffset: null,
  }).as('responsesRead');
  cy.visit(`/en/dreps/${drep}/notes/1`);
  cy.wait(['@noteRead', '@responsesRead']);
  cy.get('[data-note-detail] h1').should('have.text', 'Stored note');
  cy.get('[data-user-content]')
    .should('have.length', 2)
    .then(($bodies) => {
      for (const body of $bodies) {
        expect(body.querySelectorAll('h4')).to.have.length(1);
        expect(body.querySelectorAll('h5')).to.have.length(1);
        expect(body.querySelectorAll('h6')).to.have.length(1);
        expect(
          body.querySelectorAll('h1,h2,h3,img,iframe,script,video'),
        ).to.have.length(0);
        expect(body.textContent).to.contain(
          '<script>window.__notesXss = true</script>',
        );
        expect(body.textContent).to.contain('<img src=');
        expect(body.textContent).to.contain('<iframe src=');
        expect(body.textContent).to.contain('[unsafe](javascript:alert(1))');
      }
      expect($bodies[0].textContent).to.contain(`![outside](${outside})`);
      expect($bodies[1].textContent).to.contain(`![restricted](${legacy})`);
      expect($bodies[1].querySelector('strong')?.textContent).to.eq('Agreed.');
    });
  cy.get('main').then(($main) =>
    expect(headingViolations($main[0])).to.deep.eq([]),
  );
  cy.get(`[data-user-content] a[href="${reference}"]`)
    .should('have.attr', 'aria-label', 'Reference opens in a new tab')
    .and('have.attr', 'target', '_blank')
    .and('have.attr', 'rel', 'noopener noreferrer nofollow ugc')
    .focus()
    .should('be.focused')
    .should(($link) => {
      const style = $link[0].ownerDocument.defaultView!.getComputedStyle(
        $link[0],
        '::after',
      );
      expect(style.display).to.eq('inline');
      expect(style.content).to.contain(reference);
    });
  cy.get('[data-user-content] a[href^="javascript:"]').should('not.exist');
  cy.window().its('__notesXss').should('not.exist');
  cy.get('@outsideImage.all').should('have.length', 0);
  cy.get('@restrictedImage.all').should('have.length', 0);
});
