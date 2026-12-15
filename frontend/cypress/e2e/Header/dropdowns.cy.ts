import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';

const messages = { en, de, ja, sw, vi, zh };
// cy.press omits Enter's text event, so Chromium never generates its native click.
function enter() {
  for (const type of ['keyDown', 'keyUp']) {
    cy.then(() =>
      Cypress.automation('remote:debugger:protocol', {
        command: 'Input.dispatchKeyEvent',
        params: {
          type,
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          ...(type === 'keyDown' ? { text: '\r' } : {}),
        },
      }),
    );
  }
}
function contrast(item: HTMLElement, panel: Element) {
  const doc = item.ownerDocument;
  const win = doc.defaultView!;
  const canvas = doc.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d')!;
  const paint = (color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
  };
  const pixel = () => ctx.getImageData(0, 0, 1, 1).data;
  const style = win.getComputedStyle(item);
  paint(win.getComputedStyle(panel).backgroundColor);
  expect(pixel()[3], 'opaque wallet menu surface').to.equal(255);
  // The keyboard highlight is a translucent tint, not the text's backdrop on its own.
  paint(style.backgroundColor);
  const background = pixel();
  paint(style.color);
  const foreground = pixel();
  const luminance = (color: Uint8ClampedArray) => {
    const [r, g, b] = Array.from(color.slice(0, 3), (n) => {
      const channel = n / 255;
      return channel <= 0.04045
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return r * 0.2126 + g * 0.7152 + b * 0.0722;
  };
  const a = luminance(foreground),
    b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
function fits(selector: string, width: number) {
  cy.get(selector)
    .should('be.visible')
    .and(($panel) => {
      const rect = $panel[0].getBoundingClientRect();
      expect(rect.left).to.be.at.least(15);
      expect(rect.right).to.be.at.most(width - 15);
      expect(rect.bottom).to.be.at.most(900);
    });
}
describe('header dropdowns', () => {
  beforeEach(() => {
    cy.intercept('GET', 'https://raw.githubusercontent.com/**', '# CIP-1694');
    cy.intercept('GET', 'https://api.github.com/**', []);
  });
  for (const theme of ['light', 'dark']) {
    for (const width of [375, 768, 1280, 1536]) {
      it(`fits and dismisses both popups at ${width}px in ${theme}`, () => {
        cy.viewport(width, 900);
        cy.visit('/en', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.get(
          `header button[aria-label="Theme: ${theme === 'dark' ? 'Dark' : 'Light'}"]`,
        ).should('exist');
        cy.get('[data-testid=header-wallet-button]')
          .should('have.length', 1)
          .focus();
        cy.press(Cypress.Keyboard.Keys.SPACE);
        fits('[role=menu][aria-label=Wallet]', width);
        cy.get('[role=menu]')
          .find('[role=menuitem]')
          .should('have.length', 2)
          .and('not.contain', 'Connect wallet')
          .and('contain', en.votingCenter.roleAccess.menu)
          .and('contain', 'Preferences');
        cy.focused().should(($item) => {
          expect($item).to.have.attr('data-testid', 'wallet-menu-roles');
          const panel = $item[0].closest('[role=menu][aria-label=Wallet]');
          expect(panel, 'wallet menu surface behind the focused item').not.to.be
            .null;
          expect(
            contrast($item[0], panel!),
            'focused Roles text contrast',
          ).to.be.at.least(4.5);
        });
        cy.press(Cypress.Keyboard.Keys.DOWN);
        cy.focused().should('have.attr', 'data-preferences-entry');
        cy.press(Cypress.Keyboard.Keys.DOWN);
        cy.focused().should('have.attr', 'data-testid', 'wallet-menu-roles');
        cy.press(Cypress.Keyboard.Keys.ESC);
        cy.get('[data-testid=header-wallet-button]')
          .should('be.focused')
          .and('have.attr', 'aria-expanded', 'false');
        enter();
        fits('[role=menu][aria-label=Wallet]', width);
        cy.get('header').click('topLeft');
        cy.get('[data-testid=header-wallet-button]').should(
          'have.attr',
          'aria-expanded',
          'false',
        );
        cy.get('[data-testid=header-notifications-button]')
          .should('have.length', 1)
          .focus();
        enter();
        fits('[role=dialog][aria-labelledby]', width);
        cy.contains(
          '[role=dialog]',
          'Connect your wallet to see notifications.',
        ).should('be.visible');
        cy.focused().should('contain', 'Connect wallet');
        cy.press(Cypress.Keyboard.Keys.ESC);
        cy.get('[data-testid=header-notifications-button]')
          .should('be.focused')
          .and('have.attr', 'aria-expanded', 'false');
        cy.get('[data-testid=header-wallet-button]').click();
        cy.screenshot(`dropdown-wallet-${width}-${theme}`, {
          capture: 'viewport',
        });
        cy.press(Cypress.Keyboard.Keys.ESC);
        cy.get('[data-testid=header-notifications-button]').click();
        cy.screenshot(`dropdown-notifications-${width}-${theme}`, {
          capture: 'viewport',
        });
        cy.contains('[role=dialog] button', 'Connect wallet').click();
        cy.get('[data-testid=login-modal]').should('be.visible');
      });
    }
  }
  for (const locale of Object.keys(messages) as Array<keyof typeof messages>) {
    it(`renders localized wallet and notification copy in ${locale}`, () => {
      cy.viewport(375, 900);
      cy.visit(`/${locale}`, {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, theme: 'light' }),
          );
        },
      });
      cy.get(
        `header button[aria-label="${messages[locale].shell.theme}: ${messages[locale].shell.light}"]`,
      ).should('exist');
      cy.get('[data-testid=header-wallet-button]')
        .should('have.length', 1)
        .and('have.attr', 'aria-label', messages[locale].walletMenu.wallet)
        .click();
      cy.contains('[role=menu]', messages[locale].walletMenu.noWallet).should(
        'be.visible',
      );
      cy.get('[role=menuitem]')
        .should('have.length', 2)
        .and('contain', messages[locale].votingCenter.roleAccess.menu)
        .and('contain', messages[locale].preferences.title);
      cy.press(Cypress.Keyboard.Keys.ESC);
      cy.get('[data-testid=header-notifications-button]')
        .should('have.length', 1)
        .click();
      cy.contains(
        '[role=dialog]',
        messages[locale].notificationMenu.signedOut,
      ).should('be.visible');
    });
  }
});
