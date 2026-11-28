// Canvas silently keeps its previous fillStyle when a color string is not
// parseable, which would composite the wrong layer and could pass a failing
// sample. Paint only colors the canvas accepted.
function fill(paint: CanvasRenderingContext2D, color: string) {
  paint.fillStyle = '#000';
  paint.fillStyle = color;
  const kept = paint.fillStyle;
  paint.fillStyle = '#fff';
  paint.fillStyle = color;
  if (kept !== paint.fillStyle)
    throw new Error(`Contrast sample has an unparseable color: ${color}`);
  paint.fillRect(0, 0, 1, 1);
}

export function renderedTextContrast(element: Element): number {
  const doc = element.ownerDocument;
  const view = doc.defaultView!;
  const canvas = doc.createElement('canvas');
  canvas.width = canvas.height = 1;
  const paint = canvas.getContext('2d', { willReadFrequently: true })!;
  const ancestors: Element[] = [];
  for (
    let parent: Element | null = element;
    parent;
    parent = parent.parentElement
  )
    ancestors.unshift(parent);
  fill(paint, '#fff');
  for (const parent of ancestors) {
    const style = view.getComputedStyle(parent);
    if (style.backgroundImage !== 'none' || style.opacity !== '1')
      throw new Error(
        'Contrast sample needs pixel inspection for images or opacity groups',
      );
    fill(paint, style.backgroundColor);
  }
  const background = [...paint.getImageData(0, 0, 1, 1).data];
  fill(paint, view.getComputedStyle(element).color);
  const foreground = [...paint.getImageData(0, 0, 1, 1).data];
  const luminance = (rgba: number[]) =>
    rgba.slice(0, 3).reduce((total, channel, index) => {
      const value = channel / 255;
      return (
        total +
        (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4) *
          [0.2126, 0.7152, 0.0722][index]
      );
    }, 0);
  const a = luminance(background);
  const b = luminance(foreground);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function assertRowContrast(row: Element) {
  const doc = row.ownerDocument;
  const walker = doc.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  const measured = new Set<Element>();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement;
    if (
      !node.textContent?.trim() ||
      !element ||
      !Cypress.dom.isVisible(element) ||
      element.closest('.sr-only,svg') ||
      (element.closest('[aria-hidden="true"]') &&
        !element.closest('[role="img"][aria-label]'))
    )
      continue;
    measured.add(element);
  }
  expect(measured.size, 'nonempty contrast sample').to.be.greaterThan(0);
  for (const element of measured)
    expect(
      renderedTextContrast(element),
      element.textContent?.trim(),
    ).to.be.at.least(4.5);
}
