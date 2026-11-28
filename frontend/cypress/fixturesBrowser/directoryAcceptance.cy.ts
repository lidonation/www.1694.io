import 'cypress-axe';
import { assertRowContrast } from '../support/contrast';
import {
  assertDirectoryLayout,
  directoryEntries as entries,
} from '../support/directoryLayout';
import {
  fixtureDRep,
  fixtureStake,
  setThemePreference,
  stubAccountReads,
} from '../support/accountFixtures';

const visit = (theme: string, state = 'directory-acceptance-fixture') =>
  cy.visit(`/en/dreps/list?s=${state}`, {
    onBeforeLoad: (win) => setThemePreference(win, theme),
  });

for (const width of [320, 375, 390, 768, 1024, 1280]) {
  for (const theme of ['light', 'dark']) {
    it(`24 rows at ${width}px ${theme}: readable figures, automatic options and no overflow`, () => {
      cy.viewport(width, 900);
      visit(theme);
      entries().should('have.length', 24).and('contain.text', '山田 太郎');
      entries()
        .filter('[data-testid*="drep_always_"]')
        .should('have.length', 2)
        .each(($row) => {
          expect($row).to.contain.text('Automatic option');
          expect($row.find('button')).to.have.length(0);
          assertRowContrast($row[0]);
        });
      entries().should('contain.text', 'Name not loaded');
      assertDirectoryLayout(width);
      cy.screenshot(`directory-acceptance-${width}-${theme}`, {
        capture: 'fullPage',
      });
    });
  }
}

for (const state of [
  'directory-acceptance-fixture',
  'directory-acceptance-fixture&on_chain=active',
  'directory-state-empty',
  'directory-state-error',
]) {
  for (const theme of ['light', 'dark']) {
    it(`whole-page axe at 390px ${theme}: ${state}`, () => {
      cy.viewport(390, 900);
      visit(theme, state);
      if (state.includes('empty'))
        cy.contains('h3', 'No DReps match').should('be.visible');
      else if (state.includes('error'))
        cy.contains('h3', 'We could not load the DReps').should('be.visible');
      else entries().should('have.length', 24);
      cy.injectAxe();
      cy.checkA11y(
        undefined,
        { includedImpacts: ['serious', 'critical'] },
        (violations) => {
          expect(
            JSON.stringify(
              violations.map((violation) => ({
                id: violation.id,
                nodes: violation.nodes.slice(0, 2).map((node) => ({
                  html: node.html,
                  target: node.target,
                  reason: node.failureSummary,
                })),
              })),
            ),
          ).to.equal('[]');
        },
      );
    });
  }
}

for (const theme of ['light', 'dark']) {
  it(`Your DRep tint and badge have composited 4.5:1 text contrast in ${theme}`, () => {
    cy.viewport(1280, 900);
    stubAccountReads({ isDrep: false, walletBalance: '0' });
    cy.intercept('GET', '**/auth/session', {
      stakeKey: fixtureStake,
      loginMethod: 'cardano_signer',
      expiresAt: '2099-01-01T00:00:00Z',
    });
    cy.intercept('GET', '**/auth/oauth/providers*', []);
    cy.intercept('GET', '**/voters/*/delegation', {
      drep_view: fixtureDRep,
      drep_raw: 'ab'.repeat(28),
      has_script: true,
    });
    cy.intercept('GET', '**/dreps/*/voter', { drep_name: 'Acceptance DRep' });
    visit(theme);
    entries()
      .contains('Your DRep')
      .closest('[data-testid]')
      .should(($row) => assertRowContrast($row[0]));
  });
}

it('contrast checks include visible currency glyphs hidden from the accessibility tree', () => {
  cy.viewport(1280, 900);
  visit('light');
  entries()
    .first()
    .find('[role="img"]')
    .filter(':visible')
    .first()
    .then(($figure) => {
      const glyph = $figure[0].querySelector<HTMLElement>(
        '[aria-hidden="true"]',
      )!;
      assertRowContrast($figure[0]);
      glyph.style.color = 'transparent';
      expect(() => assertRowContrast($figure[0])).to.throw('4.5');
    });
});

it('contrast checks fail closed on a color the canvas cannot parse', () => {
  cy.viewport(1280, 900);
  visit('light');
  entries()
    .first()
    .then(($row) => {
      const view = $row[0].ownerDocument.defaultView!;
      const real = view.getComputedStyle.bind(view);
      cy.stub(view, 'getComputedStyle').callsFake(
        (element: Element) =>
          new Proxy(real(element), {
            get: (style, key) => {
              if (key === 'backgroundColor') return 'not-a-color';
              const value = Reflect.get(style, key, style);
              return typeof value === 'function' ? value.bind(style) : value;
            },
          }),
      );
      expect(() => assertRowContrast($row[0])).to.throw('unparseable color');
    });
});

it('raw HTML and hydrated content retain metadata, locale links and crawlable row anchors', () => {
  cy.viewport(390, 900);
  const path = '/en/dreps/list?s=directory-acceptance-fixture';
  let hrefs: string[] = [];
  cy.request(path).then(({ status, body }) => {
    expect(status).to.eq(200);
    const raw = new DOMParser().parseFromString(body, 'text/html');
    raw.querySelectorAll('script').forEach((script) => script.remove());
    hrefs = [...raw.querySelectorAll('[data-testid^="drep-id-"] a[href]')]
      .map((a) => a.getAttribute('href')!)
      .sort();
    expect(hrefs).to.have.length(48);
    expect(
      raw.querySelector('meta[name="description"]')?.getAttribute('content'),
    ).not.to.be.empty;
    expect(
      raw.querySelector('link[rel="canonical"]')?.getAttribute('href'),
    ).to.eq(`https://www.1694.io${path}`);
    expect(
      [...raw.querySelectorAll('link[hreflang]')].map((a) =>
        a.getAttribute('hreflang'),
      ),
    ).to.include.members(['en', 'de', 'ja', 'sw', 'zh', 'vi']);
  });
  visit('light');
  entries().should('have.length', 24);
  cy.get('[data-testid^="drep-id-"] a[href]').should(($links) => {
    expect([...$links].map((a) => a.getAttribute('href')).sort()).to.deep.equal(
      hrefs,
    );
  });
});

export {};
