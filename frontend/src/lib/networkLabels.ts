import type { NetworkNode } from './entityNetwork';
import { nodeRadius, sizeStep, type Point } from './networkSizes';

/** CSS pixels. */
export const labelSize = 12;
const gap = 3;
// About one em for a Chinese or Japanese character, and a little over half for a Latin one.
const textWidth = (text: string) =>
  [...text].reduce(
    (sum, letter) =>
      sum + labelSize * (letter.codePointAt(0)! > 0x2e7f ? 1 : 0.58),
    0,
  );

type Box = { left: number; right: number; top: number; bottom: number };
const overlap = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const rank = (node: NetworkNode, currency: string) =>
  node.kind === 'funder'
    ? 10
    : node.kind === 'entity'
      ? sizeStep(node, currency)
      : 0;

/**
 * The names with room at this zoom, by node ID: funding sources first, then the largest
 * entities. `shift` keeps a name at the edge inside the picture. `pixel` is the size of
 * one CSS pixel in the picture's units, so more names fit as a reader zooms in.
 */
export function networkLabels({
  nodes,
  at,
  name,
  first,
  currency,
  pixel,
  width,
}: {
  nodes: NetworkNode[];
  at: (id: string) => Point;
  name: (node: NetworkNode) => string;
  /** Named before all others: the selected node and what it is linked to. */
  first?: ReadonlySet<string>;
  currency: string;
  pixel: number;
  width: number;
}) {
  const taken: Box[] = nodes
    .filter(({ kind }) => kind === 'funder')
    .map((node) => {
      const { x, y } = at(node.id);
      const r = nodeRadius(node, currency);
      return { left: x - r, right: x + r, top: y - r, bottom: y + r };
    });
  const labels = new Map<string, { text: string; shift: number }>();
  const ordered = nodes.toSorted(
    (a, b) =>
      Number(first?.has(b.id) ?? 0) - Number(first?.has(a.id) ?? 0) ||
      rank(b, currency) - rank(a, currency) ||
      (a.id < b.id ? -1 : 1),
  );
  for (const node of ordered) {
    const text = name(node);
    const { x, y } = at(node.id);
    const half = (textWidth(text) / 2) * pixel;
    const middle = Math.max(half, Math.min(width - half, x));
    const top = y + nodeRadius(node, currency) + gap * pixel;
    const box = {
      left: middle - half,
      right: middle + half,
      top,
      bottom: top + labelSize * 1.25 * pixel,
    };
    if (taken.some((other) => overlap(box, other))) continue;
    taken.push(box);
    labels.set(node.id, { text, shift: middle - x });
  }
  return labels;
}
