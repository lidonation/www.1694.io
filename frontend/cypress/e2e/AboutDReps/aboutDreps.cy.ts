import { bech32 } from 'bech32';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';
import type axe from 'axe-core';

const catalogs = { en, de, ja, sw, vi, zh };
const widths = [375, 768, 1280, 1536];
const themes = ['light', 'dark'] as const;
const drep = bech32.encode('drep', bech32.toWords(new Uint8Array(28).fill(1)));
const stake = bech32.encode(
  'stake_test',
  bech32.toWords(Uint8Array.from([0xe0, ...Array(28).fill(2)])),
);

function visit(locale: string, theme: string) {
  cy.visit(`/${locale}/dreps`, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.get('html').should('have.attr', 'data-theme', theme);
  cy.document().then((doc) => doc.fonts.ready);
}
function assertReadingLayout(width: number) {
  cy.get('article').should(($article) => {
    const doc = $article[0].ownerDocument;
    const rect = $article[0].getBoundingClientRect();
    expect(rect.width).to.be.at.most(720);
    expect(doc.documentElement.scrollWidth).to.be.at.most(
      doc.documentElement.clientWidth,
    );
    if (width === 1536) {
      expect(rect.width).to.equal(720);
      expect(rect.left).to.be.closeTo(
        (doc.documentElement.clientWidth - 720) / 2,
        1,
      );
      const rail = $article[0].parentElement!.querySelector('nav');
      expect(rail).not.to.be.null;
    }
    for (const child of $article[0].querySelectorAll('h1,h2,p,ol,table,a')) {
      if (!(child as HTMLElement).checkVisibility()) continue;
      const box = child.getBoundingClientRect();
      expect(box.left, child.textContent?.slice(0, 30)).to.be.at.least(
        rect.left - 1,
      );
      expect(box.right, child.textContent?.slice(0, 30)).to.be.at.most(
        rect.right + 1,
      );
    }
  });
  cy.get('article table').should(
    width >= 768 ? 'be.visible' : 'not.be.visible',
  );
  cy.get('article table tbody tr').should('have.length', 7);
  cy.assertHeadingHierarchy();
}
function assertContrastAndA11y() {
  cy.readFile('node_modules/axe-core/axe.min.js').then((source) => {
    cy.window().then(async (win) => {
      const script = win.document.createElement('script');
      script.textContent = source;
      win.document.head.append(script);
      const result = await (win as unknown as { axe: typeof axe }).axe.run(
        'article',
        { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      );
      expect(
        result.violations.map((v) => ({
          id: v.id,
          targets: v.nodes.map((n) => n.target),
        })),
      ).to.deep.equal([]);
    });
  });
}
function connect(owner: boolean) {
  const api = Cypress.expose('backendUrl');
  cy.intercept('GET', `${api}/dreps/${stake}/profile-data`, {
    isDrep: owner,
    selfDRepRaw: '00'.repeat(28),
    selfDRepView: drep,
    delegatedToDRepView: drep,
    walletBalance: '1000000',
  }).as('aboutDrepsProfile');
  cy.intercept('GET', `${api}/misc/stake-addr/${stake}/payment`, []);
  cy.intercept('GET', `${api}/auth/oauth/providers*`, []);
  cy.intercept('GET', `${api}/dreps/*/claimed-profiles`, []);
  cy.intercept('GET', `${api}/dreps/verify-ownership*`, {
    result: owner,
    signatures: [],
  }).as('aboutDrepsOwnership');
  cy.intercept('GET', `${api}/dreps/*/voter`, {
    drep_name: 'Ada Lovelace',
    active: true,
    retired: false,
  }).as('aboutDrepsVoter');
  cy.intercept('GET', `${api}/voters/*/delegation`, {
    drep_view: drep,
    has_script: false,
  }).as('aboutDrepsDelegation');
  cy.intercept('GET', `${api}/auth/session`, {
    stakeKey: stake,
    loginMethod: 'cardano_signer',
    expiresAt: '2099-01-01T00:00:00.000Z',
  }).as('aboutDrepsSession');
  cy.reload();
  cy.wait(
    [
      '@aboutDrepsSession',
      '@aboutDrepsProfile',
      '@aboutDrepsDelegation',
      '@aboutDrepsVoter',
    ],
    { requestTimeout: 10000 },
  );
  if (owner) cy.wait('@aboutDrepsOwnership', { requestTimeout: 10000 });
  cy.contains('article h2', owner ? 'Your profile' : 'Your delegation', {
    timeout: 10000,
  }).should('be.visible');
}

describe('About DReps reading page', () => {
  for (const [locale, messages] of Object.entries(catalogs)) {
    for (const theme of themes) {
      for (const width of widths) {
        it(`fits ${locale} ${theme} at ${width}px`, () => {
          cy.viewport(width, 900);
          visit(locale, theme);
          cy.contains('h1', messages.learn.aboutDreps.title).should(
            'be.visible',
          );
          cy.get('main nav')
            .first()
            .within(() => {
              cy.contains('span', messages.learn.aboutDreps.learn).should(
                'be.visible',
              );
              cy.contains('a', messages.learn.aboutDreps.learn).should(
                'not.exist',
              );
            });
          cy.contains('article a', messages.drepRegistration.title)
            .should('have.attr', 'href', `/${locale}/dreps/register`)
            .and('not.have.attr', 'target');
          assertReadingLayout(width);
          cy.contains('main nav', messages.learn.aboutDreps.contents).within(
            () => {
              cy.get('button').should(
                width < 1024 ? 'be.visible' : 'not.be.visible',
              );
              if (width >= 1024) cy.get('a').should('have.length', 5);
            },
          );
          if (locale === 'en') {
            assertContrastAndA11y();
            cy.screenshot(`about-dreps-${width}-${theme}`, {
              capture: 'fullPage',
            });
          }
        });
      }
    }
  }
  for (const owner of [false, true]) {
    for (const theme of themes) {
      for (const width of widths) {
        it(`fits ${owner ? 'owner' : 'connected'} ${theme} at ${width}px`, () => {
          cy.viewport(width, 900);
          visit('en', theme);
          connect(owner);
          assertReadingLayout(width);
          if (owner) {
            cy.contains('article a', 'Edit your profile').should(
              'have.attr',
              'href',
              '/en/dreps/workflow/profile/update/step1',
            );
            cy.contains('article a', 'Write a note').should(
              'have.attr',
              'href',
              '/en/dreps/workflow/notes/new',
            );
            cy.contains('main', 'Become a DRep').should('not.exist');
          } else {
            cy.contains('article a', 'View their timeline').should(
              'have.attr',
              'href',
              `/en/dreps/${drep}/timeline`,
            );
            cy.contains('article', 'You delegate to Ada Lovelace.').should(
              'be.visible',
            );
          }
          if (width === 1280) {
            assertContrastAndA11y();
            cy.screenshot(
              `about-dreps-${owner ? 'owner' : 'connected'}-${theme}`,
              { capture: 'fullPage' },
            );
          }
        });
      }
    }
  }
  it('opens contents with keyboard, dismisses back to trigger and navigates to a section', () => {
    cy.viewport(375, 900);
    visit('en', 'dark');
    cy.contains('main button', 'On this page').focus();
    cy.press(Cypress.Keyboard.Keys.DOWN);
    cy.get('[role=menu]').should('be.visible');
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.focused().should('contain.text', 'On this page');
    cy.press(Cypress.Keyboard.Keys.DOWN);
    cy.contains('[role=menuitem]', 'How delegation works').focus();
    cy.press(Cypress.Keyboard.Keys.ENTER);
    cy.location('hash').should('eq', '#how-delegation-works');
    cy.focused().should('have.id', 'how-delegation-works');
    cy.focused().should('have.css', 'outline-style', 'solid');
  });
  it('marks the current contents section as the reader scrolls', () => {
    cy.viewport(1536, 900);
    visit('en', 'light');
    cy.document().then((doc) => doc.fonts.ready);
    cy.get('#how-delegation-works').then(([heading]) => {
      const win = heading.ownerDocument.defaultView!;
      win.scrollTo({
        top:
          win.scrollY +
          heading.getBoundingClientRect().top -
          win.innerHeight / 3 +
          24,
        behavior: 'instant',
      });
    });
    cy.get('#how-delegation-works').should(([heading]) => {
      const win = heading.ownerDocument.defaultView!;
      expect(heading.getBoundingClientRect().top).to.be.lessThan(
        win.innerHeight / 3,
      );
    });
    cy.get('main a[href="#how-delegation-works"]').should(
      'have.attr',
      'aria-current',
      'location',
    );
    cy.get('article').then(($article) => {
      const rail = $article[0]
        .parentElement!.querySelector('nav')!
        .getBoundingClientRect();
      const available = $article[0].ownerDocument.documentElement.clientWidth;
      expect(rail.left).to.be.closeTo((available - 1440) / 2, 1);
      expect(rail.width).to.equal(256);
      expect(rail.top).to.be.at.least(0);
      expect(rail.bottom).to.be.at.most(900);
    });
  });
});
