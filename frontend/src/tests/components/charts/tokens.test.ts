// @vitest-environment node
import { expect, test } from 'vitest';
import tokens from '../../../../../docs/specs/ui-ux/assets/tokens.json';
const roles = [
  'action-primary',
  'accent-text',
  'status-info',
  'text-secondary',
  'status-success',
] as const;
function luminance(hex: string) {
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)!
    .map((h) => parseInt(h, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
test('five aliases match their roles in both themes and exceed 3:1 on raised surfaces', () => {
  for (const [index, role] of roles.entries()) {
    const alias = tokens.color[`data-${index + 1}` as 'data-1'];
    expect(alias.$value).toBe(`{color.${role}}`);
    for (const mode of ['light', 'dark'] as const) {
      const value = alias.$extensions['io.1694.mode'][mode];
      expect(value).toBe(tokens.color[role].$extensions['io.1694.mode'][mode]);
      const a = luminance(value),
        b = luminance(
          tokens.color['surface-raised'].$extensions['io.1694.mode'][mode],
        );
      expect(
        (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
      ).toBeGreaterThanOrEqual(3);
    }
  }
});
