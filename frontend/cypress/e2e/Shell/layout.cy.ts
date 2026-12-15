import routes from './routes.json';
import { headingViolations } from '../../support/headingHierarchy';

const drep = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const voter =
  'stake_test1uzr3hs7r7au7tlx5s3hzsm8v0qtdt5mnyefmrlve0n6akcs2gwjsc';
const pathFor = (file: string) =>
  `/en/${file
    .replace(/(^|\/)page\.tsx$/, '')
    .replace('[drepid]', drep)
    .replace('[voterId]', voter)
    .replace('[id]', '20')
    .replace('[tx_hash]', 'a'.repeat(64))
    .replace('[index]', '0')
    .replace('[slug]', 'pragma')
    .replace('[noteid]', '1')
    .replace('[[...parts]]', 'claims')
    .replace('[...rest]', 'no-such-shell-route')}`;

function marginAt(width: number) {
  if (width >= 1536) return 48;
  if (width >= 1024) return 40;
  if (width >= 768) return 32;
  return 16;
}

function assertShell() {
  cy.get('header').not('main header').should('have.length', 1);
  cy.get('main').should('have.length', 1).and('have.attr', 'id', 'content');
  // Cards may carry their own <footer> inside main; only the site footer counts.
  cy.get('footer').not('main footer').should('have.length', 1);
  cy.get('main main, main [role="banner"], main [role="contentinfo"]').should(
    'not.exist',
  );
  cy.get('main > .shell-container').should('have.length', 1);
}

describe('shared locale shell', () => {
  beforeEach(() => {
    // Exercise shell persistence even when page data is unavailable.
    cy.intercept(`${Cypress.expose('backendUrl')}/**`, {
      statusCode: 404,
      body: {},
    });
    cy.intercept('GET', 'https://raw.githubusercontent.com/**', '');
    cy.intercept('GET', 'https://api.github.com/**', []);
  });

  for (const file of routes) {
    it(`renders one shell for ${file} with unavailable page data`, () => {
      cy.visit(pathFor(file), { failOnStatusCode: false });
      assertShell();
    });
  }

  it('keeps the shell around a locale not-found page', () => {
    cy.visit('/en/no-such-shell-route', { failOnStatusCode: false });
    assertShell();
    cy.assertHeadingHierarchy();
  });

  it('has a hidden-until-focused skip link that moves focus to main', () => {
    cy.visit('/en');
    cy.get('.shell-skip-link').should('have.attr', 'href', '#content');
    cy.get('.shell-skip-link').should(($link) => {
      expect($link[0].getBoundingClientRect().bottom).to.be.at.most(0);
    });
    cy.document().then((doc) => {
      expect(
        doc.querySelector('a, button, input, select, textarea, [tabindex="0"]'),
      ).to.equal(doc.querySelector('.shell-skip-link'));
    });
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should('have.class', 'shell-skip-link').and('be.visible');
    cy.press(Cypress.Keyboard.Keys.ENTER);
    cy.focused().should('have.id', 'content');
  });

  for (const [width, expected] of [
    [375, 343],
    [768, 704],
    [1024, 944],
    [1280, 1200],
    [1440, 1200],
    [1536, 1440],
    [1920, 1440],
  ]) {
    it(`uses the ${expected}px reference grid at ${width}px (less any reserved scrollbar)`, () => {
      cy.viewport(width, 900);
      cy.visit('/en');
      cy.get('main > .shell-container').then(($container) => {
        const rect = $container[0].getBoundingClientRect();
        const available =
          $container[0].ownerDocument.documentElement.clientWidth;
        const minimumMargin = marginAt(width);
        const cap = width >= 1536 ? 1440 : 1200;
        const contentWidth = Math.min(cap, available - minimumMargin * 2);
        expect(rect.width).to.be.closeTo(contentWidth, 1);
        expect(rect.left).to.be.closeTo((available - contentWidth) / 2, 1);
      });
    });
  }
});

describe('reference grid without a reserved classic scrollbar', () => {
  for (const [viewport, width, margin] of [
    [1440, 1200, 120],
    [1536, 1440, 48],
  ]) {
    it(`${viewport}px reference`, () => {
      cy.viewport(viewport, 900);
      cy.intercept('GET', 'https://raw.githubusercontent.com/**', '');
      cy.intercept('GET', 'https://api.github.com/**', []);
      cy.visit('/en');
      cy.document().then((doc) => {
        doc.documentElement.style.scrollbarWidth = 'none';
      });
      cy.get('main > .shell-container').should(($container) => {
        const rect = $container[0].getBoundingClientRect();
        expect(rect.width).to.equal(width);
        expect(rect.left).to.equal(margin);
      });
    });
  }
});

describe('heading checker browser visibility', () => {
  it('uses computed visibility without dropping screen-reader-only headings', () => {
    cy.visit('/en/no-such-shell-route', { failOnStatusCode: false });
    cy.document().then((doc) => {
      const root = doc.createElement('div');
      root.innerHTML =
        '<h1>Page</h1><h2 class="sr-only">Section</h2><h3>Detail</h3><div class="hidden"><h5>Hidden</h5></div>';
      doc.body.append(root);
      try {
        expect(headingViolations(root)).to.deep.equal([]);
        root.querySelector('h2')!.className = 'hidden';
        expect(headingViolations(root)).to.include(
          'Skipped page heading level: h1 to h3',
        );
      } finally {
        root.remove();
      }
    });
  });
});
