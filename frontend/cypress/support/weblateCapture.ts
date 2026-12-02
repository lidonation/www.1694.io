import './profileFixture';
import { captureView } from '../../src/capture/captureView';
import { visibleKeys } from '../../src/capture/visibleKeys';
import type { CaptureEntry } from '../../scripts/weblate/contracts';
beforeEach(() => {
  cy.intercept('GET', `${Cypress.expose('backendUrl')}/**`, (request) =>
    request.continue(),
  );
});
Cypress.Commands.add(
  'weblateVisit',
  (url: string, options?: Partial<Cypress.VisitOptions>) => {
    cy.request('DELETE', '/api/weblate-capture');
    return cy.visit(url, options);
  },
);
Cypress.Commands.add('weblate', (state: string) => {
  let width: number;
  let name: string;
  cy.window().then((win) => {
    width = win.innerWidth;
    expect([375, 1280]).to.include(width);
    name = `1694-en-${state}-${width}`;
  });
  let records: CaptureEntry[];
  cy.request('/api/weblate-capture').then((response) => {
    expect(response.status).to.equal(200);
    expect(response.body).to.be.an('array');
    records = response.body;
  });
  cy.window()
    .should((win) => {
      expect(
        (win as unknown as Record<string, unknown>).__1694_WEBLATE_CAPTURE__,
        'capture formatter loaded in browser',
      ).to.exist;
    })
    .then((win) => {
      expect(win.document.documentElement.lang).to.equal('en');
      const registry = (
        win as unknown as Record<string, Map<string, CaptureEntry>>
      ).__1694_WEBLATE_CAPTURE__;
      expect(registry, 'capture formatter loaded in browser').to.exist;
      records.push(...registry.values());
      return win.document.fonts.ready;
    });
  // Fixed dialogs must not be repeated by full-page screenshot stitching.
  cy.document().then((doc) => {
    const view = captureView(doc);
    const keys = visibleKeys(doc, records, view.isVisible);
    expect(keys.length, `rendered keys for ${name}`).to.be.greaterThan(0);
    cy.screenshot(name, { capture: view.capture, overwrite: true });
    cy.task('weblate:record', { name, file: `${name}.png`, width, keys });
  });
});
declare global {
  namespace Cypress {
    interface Chainable {
      weblateVisit(
        url: string,
        options?: Partial<Cypress.VisitOptions>,
      ): Chainable<Window>;
      weblate(state: string): Chainable<void>;
    }
  }
}
