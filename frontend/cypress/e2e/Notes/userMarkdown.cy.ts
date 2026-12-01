import { headingViolations } from '../../support/headingHierarchy';

const outside = 'https://markdown-image.example.invalid/chart.png';
const reference = 'https://reference.example.invalid/report.pdf?edition=2';

it('renders stored notes and responses without loading any writer-supplied image', () => {
  const backend = Cypress.expose('backendUrl');
  const legacy = `${backend}/attachments/restricted.png`;
  const noteSource = `## Published decision\n\n[Reference](${reference})\n\n![outside](${outside})`;
  const responseSource = `### A response\n\n**Agreed.**\n\n![restricted](${legacy})`;
  const comments = [
    {
      id: 2,
      voter: 'stake_test1fixture',
      createdAt: '2026-11-21T10:00:00Z',
      content: responseSource,
      comments: [],
      reactions: [],
    },
  ];

  cy.intercept('GET', outside, { statusCode: 404 }).as('outsideImage');
  cy.intercept('GET', legacy, { statusCode: 404 }).as('restrictedImage');
  cy.intercept('GET', `${backend}/notes/all*`, {
    body: {
      notes: [
        {
          note_id: 11,
          note_title: 'Stored note',
          note_content: noteSource,
          note_createdAt: '2026-11-20T10:00:00Z',
          comments,
          reactions: [],
        },
      ],
    },
  });
  cy.intercept('GET', `${backend}/notes/11/single`, { body: { comments } });
  cy.visit('/en/dreps/notes');
  cy.contains('button', 'View Responses (1)').click();

  cy.get('[data-user-content]')
    .should('have.length', 2)
    .then(($bodies) => {
      expect($bodies[0].querySelector('h4')?.textContent).to.eq(
        'Published decision',
      );
      expect($bodies[1].querySelector('h4')?.textContent).to.eq('A response');
      expect($bodies[1].querySelector('strong')?.textContent).to.eq('Agreed.');
      expect($bodies[0].textContent).to.contain(`![outside](${outside})`);
      expect($bodies[1].textContent).to.contain(`![restricted](${legacy})`);
      expect($bodies.find('img, iframe, video')).to.have.length(0);
    });
  cy.get('main').then(($main) =>
    expect(headingViolations($main[0])).to.deep.eq([]),
  );
  cy.get(`[data-user-content] a[href="${reference}"]`)
    .should('have.attr', 'aria-label', 'Reference opens in a new tab')
    .focus()
    .should(($link) => {
      const style = $link[0].ownerDocument.defaultView!.getComputedStyle(
        $link[0],
        '::after',
      );
      expect(style.display).to.eq('inline');
      expect(style.content).to.contain(reference);
    });
  cy.get('@outsideImage.all').should('have.length', 0);
  cy.get('@restrictedImage.all').should('have.length', 0);
});
