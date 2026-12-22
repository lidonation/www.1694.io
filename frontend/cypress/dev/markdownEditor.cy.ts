import 'cypress-axe';
import { formattedView, markdownView } from '../support/markdownEditor';

const source = (name: string) =>
  cy.get(`[data-example=${name}] [data-source]`).invoke('text');

function open(width: number, theme: 'light' | 'dark') {
  cy.viewport(width, 900);
  cy.visit('/en/dev/markdown-editor', {
    onBeforeLoad: (window) =>
      window.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      ),
  });
  cy.get('html').should('have.attr', 'data-theme', theme);
  formattedView('[data-example=note]').should('be.visible');
}

for (const [width, theme] of [
  [390, 'dark'],
  [768, 'light'],
  [1280, 'light'],
  [1280, 'dark'],
] as const)
  it(`fits and passes accessibility checks at ${width}px ${theme}`, () => {
    open(width, theme);
    cy.document().then((document) =>
      expect(document.documentElement.scrollWidth).to.be.at.most(width),
    );
    cy.injectAxe();
    cy.checkA11y('[data-slot=markdown-editor]', {});
    cy.screenshot(`markdown-editor-${width}-${theme}`, {
      capture: 'fullPage',
    });
  });

it('writes Markdown from typing, shortcuts and the toolbar', () => {
  open(1280, 'light');
  const example = '[data-example=response]';
  formattedView(example)
    .click()
    .type('- Milestones{enter}Audits{enter}{enter}Vote ')
    .type('{ctrl+b}no{ctrl+b} today');
  source('response').should(
    'eq',
    '- Milestones\n- Audits\n\nVote **no** today',
  );
  cy.get(`${example} [data-reader] strong`).should('have.text', 'no');
  formattedView(example).type('{selectall}');
  cy.get(example).find('button[aria-label="Quotation"]').click();
  source('response').should('match', /^> - Milestones/);
  formattedView(example).should('be.focused');
});

it('adds a link in a popup and returns to the text', () => {
  open(390, 'light');
  const example = '[data-example=response]';
  formattedView(example).click().type('See ');
  cy.get(example).find('button[aria-label="Add or change a link"]').click();
  cy.focused().type('1694.io{enter}');
  source('response').should('eq', 'See <https://1694.io/>');
  formattedView(example).should('be.focused').type(' now');
  source('response').should('eq', 'See <https://1694.io/> now');
});

it('describes an added picture and edits a table', () => {
  open(1280, 'light');
  const example = '[data-example=note]';
  formattedView(example).contains('Withdrawals').click();
  cy.get(`${example} input[type=file]`).selectFile(
    {
      contents: Cypress.Buffer.from('GIF89a'),
      fileName: 'chart.gif',
      mimeType: 'image/gif',
    },
    { force: true },
  );
  cy.contains('[data-slot=field]:has(> label)', 'Describe this picture')
    .find('input')
    .last()
    .type('Spending chart');
  source('note').should('contain', '![Spending chart](/attachments/files/');
  formattedView(example).contains('td', 'Events fund').click();
  cy.get(example).contains('button', 'Add row').click();
  cy.get(`${example} [data-reader] tr`).should('have.length', 4);
});

it('keeps HTML as Markdown and pastes Markdown as formatting', () => {
  open(1280, 'light');
  cy.get('[data-example=rationale] textarea').should(
    'have.value',
    'I vote **No**, for <u>one</u> reason.',
  );
  const example = '[data-example=response]';
  formattedView(example)
    .click()
    .then(($box) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData(
        'text/plain',
        '## Budget\n\n**Because** it matters',
      );
      $box[0].dispatchEvent(
        new ClipboardEvent('paste', {
          clipboardData,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
  cy.get(`${example} [contenteditable] h2`).should('have.text', 'Budget');
  markdownView(example).should(
    'have.value',
    '## Budget\n\n**Because** it matters',
  );
});
