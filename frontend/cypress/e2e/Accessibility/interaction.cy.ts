const samples = [
  'main button[type="submit"]',
  '[data-home-take-part] a',
  '.home-opening a[href="/en/dreps/list"]',
  'header .header-nav-item',
  'header .header-icon-button',
  'footer .footer-link',
];
type Measurement = {
  selector: string;
  state: string;
  text: number;
  ring?: number;
};

function forceState(selector: string, states: string[]) {
  cy.get(selector).first().invoke('attr', 'data-contrast-sample', 'current');
  cy.then(async () => {
    const send = (command: string, params: object = {}) =>
      Cypress.automation('remote:debugger:protocol', { command, params });
    await send('DOM.enable');
    await send('CSS.enable');
    const { root } = (await send('DOM.getDocument', {
      depth: -1,
      pierce: true,
    })) as { root: { nodeId: number } };
    // Search only the live app: Cypress's snapshot frames can copy the marker.
    const { nodeId: frameId } = (await send('DOM.querySelector', {
      nodeId: root.nodeId,
      selector: 'iframe.aut-iframe',
    })) as { nodeId: number };
    const { node: frame } = (await send('DOM.describeNode', {
      nodeId: frameId,
    })) as { node: { contentDocument?: { nodeId: number } } };
    const documentId = frame.contentDocument?.nodeId ?? 0;
    expect(documentId, 'live app document').to.be.greaterThan(0);
    const { nodeIds } = (await send('DOM.querySelectorAll', {
      nodeId: documentId,
      selector: '[data-contrast-sample="current"]',
    })) as { nodeIds: number[] };
    expect(nodeIds, selector).to.have.length(1);
    await send('CSS.forcePseudoState', {
      nodeId: nodeIds[0],
      forcedPseudoClasses: states,
    });
  });
  cy.get(selector).first().invoke('removeAttr', 'data-contrast-sample');
  // Cypress's application iframe has no hover capability; preview uses the same CSS branch.
  if (states.length)
    cy.get(selector)
      .first()
      .invoke(
        'attr',
        'data-preview',
        states.includes('hover') ? 'hover' : 'focus',
      );
  else cy.get(selector).first().invoke('removeAttr', 'data-preview');
}
function measure(
  selector: string,
  focus: boolean,
  measurements: Measurement[],
) {
  cy.get(selector)
    .first()
    .should(($target) => {
      const element = $target[0];
      const doc = element.ownerDocument;
      const canvas = doc.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d')!;
      const rgb = (color: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const ancestors: Element[] = [];
      for (
        let parent: Element | null = element;
        parent;
        parent = parent.parentElement
      )
        ancestors.unshift(parent);
      const paint = (layers: Element[]) => {
        ctx.clearRect(0, 0, 1, 1);
        for (const parent of layers) {
          ctx.fillStyle = getComputedStyle(parent).backgroundColor;
          ctx.fillRect(0, 0, 1, 1);
        }
        return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const background = paint(ancestors);
      const surrounding = paint(ancestors.slice(0, -1));
      const luminance = (color: number[]) =>
        color
          .map((channel) => {
            const value = channel / 255;
            return value <= 0.04045
              ? value / 12.92
              : ((value + 0.055) / 1.055) ** 2.4;
          })
          .reduce(
            (sum, value, index) =>
              sum + value * [0.2126, 0.7152, 0.0722][index],
            0,
          );
      const contrast = (foreground: string, behind = background) => {
        const a = luminance(rgb(foreground));
        const b = luminance(behind);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };
      const style = getComputedStyle(element);
      expect(contrast(style.color), `${selector} text contrast`).to.be.at.least(
        4.5,
      );
      if (focus) {
        expect(style.outlineStyle).not.to.eq('none');
        expect(parseFloat(style.outlineWidth)).to.be.at.least(2);
        expect(
          contrast(
            style.outlineColor,
            parseFloat(style.outlineOffset) >= 0 ? surrounding : background,
          ),
          `${selector} focus contrast`,
        ).to.be.at.least(3);
      }
      measurements.push({
        selector,
        state: focus ? 'focus' : 'hover',
        text: contrast(style.color),
        ...(focus
          ? {
              ring: contrast(
                style.outlineColor,
                parseFloat(style.outlineOffset) >= 0 ? surrounding : background,
              ),
            }
          : {}),
      });
    });
}

function visitHome(theme: string) {
  cy.visit('/en', {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.get('html').should('have.attr', 'data-theme', theme);
}

for (const theme of ['light', 'dark']) {
  it(`measures painted hover and focus contrast in ${theme}`, () => {
    cy.viewport(1536, 900);
    visitHome(theme);
    const measurements: Measurement[] = [];
    for (const selector of samples) {
      cy.get(selector).first().should('be.visible');
      forceState(selector, ['hover']);
      cy.get(selector)
        .first()
        .should(($element) => {
          expect($element[0].matches(':hover'), 'forced hover is active').to.eq(
            true,
          );
        });
      measure(selector, false, measurements);
      forceState(selector, ['focus', 'focus-visible']);
      measure(selector, true, measurements);
      forceState(selector, []);
    }
    cy.then(() =>
      cy.writeFile(`cypress/screenshots/contrast-${theme}.json`, measurements),
    );
  });

  for (const width of [320, 1536]) {
    it(`walks the shell and home with native Tab at ${width}px in ${theme}`, () => {
      cy.viewport(width, 900);
      visitHome(theme);
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.focused().should('have.class', 'shell-skip-link').and('be.visible');
      cy.press(Cypress.Keyboard.Keys.ENTER);
      cy.focused().should('have.id', 'content');
      const visited: HTMLElement[] = [];
      let finished = false;
      for (let index = 0; index < 40; index++) {
        cy.then(() => {
          if (finished) return;
          cy.press(Cypress.Keyboard.Keys.TAB);
          cy.focused()
            .should('be.visible')
            .then(($focused) => {
              const element = $focused[0];
              if (element.closest('footer')) {
                finished = true;
                return;
              }
              visited.push(element);
              const style = getComputedStyle(element);
              expect(
                style.outlineStyle,
                element.textContent ||
                  element.getAttribute('aria-label') ||
                  element.tagName,
              ).not.to.eq('none');
              expect(parseFloat(style.outlineWidth)).to.be.at.least(2);
            });
        });
      }
      cy.then(() => {
        expect(finished, 'keyboard reaches footer without a trap').to.eq(true);
        const lower = visited.filter((element) =>
          element.closest(
            '[data-home-band], [data-home-activity], [data-home-learn], [data-home-take-part]',
          ),
        );
        expect(lower.length).to.be.at.least(5);
        for (let index = 1; index < lower.length; index++) {
          expect(
            lower[index - 1].compareDocumentPosition(lower[index]) &
              Node.DOCUMENT_POSITION_FOLLOWING,
            'main column precedes side column',
          ).not.to.eq(0);
        }
        expect(
          lower[lower.length - 1].closest('[data-home-take-part]'),
        ).not.to.eq(null);
      });
    });
  }
}
