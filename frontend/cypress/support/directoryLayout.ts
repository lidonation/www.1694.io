import { headingViolations } from './headingHierarchy';

/** Visible directory rows; tables and cards both carry the row test id. */
export const directoryEntries = () =>
  cy.get('main [data-testid^="drep-id-"]').filter(':visible');

/**
 * No page-level horizontal scroll, a valid heading outline and figures that
 * fit their cells (and the viewport, when its width is given).
 */
export function assertDirectoryLayout(width?: number) {
  cy.document().should((doc) => {
    expect(doc.documentElement.scrollWidth).to.be.at.most(
      doc.documentElement.clientWidth,
    );
    expect(headingViolations(doc)).to.deep.equal([]);
  });
  directoryEntries()
    .find('[role="img"]')
    .filter(':visible')
    .each(($value) => {
      const value = $value[0];
      expect(value.scrollWidth, value.getAttribute('aria-label')).to.be.at.most(
        value.clientWidth + 1,
      );
      if (width !== undefined)
        expect(value.getBoundingClientRect().right).to.be.at.most(width);
    });
}
