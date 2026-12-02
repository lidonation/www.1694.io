export function shortestColumns(heights: number[], gap: number) {
  const bottoms = [0, 0];
  return heights.map((value) => {
    const index = bottoms[0] <= bottoms[1] ? 0 : 1;
    const top = bottoms[index];
    const height = Math.ceil(value);
    bottoms[index] = top + height + gap;
    return { column: index + 1, top, height };
  });
}
