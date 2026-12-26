import type { Result } from 'axe-core';

/** Whole-page automated WCAG 2.0-2.2 level A/AA scan used by acceptance specs. */
export const wcagAaScan = {
  runOnly: {
    type: 'tag' as const,
    values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
  },
};

/** Fails the test with each broken rule, its elements and how to fix them. */
export function failWithViolations(violations: Result[]) {
  throw new Error(
    JSON.stringify(
      violations.map(({ id, nodes }) => ({
        id,
        nodes: nodes.map(({ target, failureSummary }) => ({
          target,
          failureSummary,
        })),
      })),
    ),
  );
}

/** Longer than the gap between content arriving and its animation starting. */
const quietMs = 250;

/**
 * Waits until entrance and growth animations end and the page keeps one height
 * for a moment. A scan taken while content fades in measures half-transparent
 * colours, and one taken while the page grows finds the footer behind content;
 * both report false contrast violations.
 */
export function motionSettled() {
  let height: number | undefined;
  let quietSince = 0;
  cy.document().should((doc) => {
    const moving = doc
      .getAnimations()
      .filter(
        (animation) =>
          animation.playState === 'running' &&
          animation.effect?.getComputedTiming().endTime !== Infinity,
      );
    const now = performance.now();
    if (moving.length || height !== doc.documentElement.scrollHeight) {
      height = doc.documentElement.scrollHeight;
      quietSince = now;
    }
    expect(moving, 'running animations').to.have.length(0);
    expect(now - quietSince, 'time without movement').to.be.at.least(quietMs);
  });
}
