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

/**
 * Waits until entrance and growth animations end. A scan taken while content
 * fades in measures the half-transparent colours and reports false contrast
 * violations.
 */
export function motionSettled() {
  cy.document().should((doc) => {
    const moving = doc
      .getAnimations()
      .filter(
        (animation) =>
          animation.playState === 'running' &&
          animation.effect?.getComputedTiming().endTime !== Infinity,
      );
    expect(moving, 'running animations').to.have.length(0);
  });
}
