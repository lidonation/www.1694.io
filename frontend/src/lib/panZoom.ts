import type { Point } from './networkSizes';

/** How a picture is moved and scaled: a point p of it shows at p × k + (x, y). */
export type PictureView = Point & { k: number };
type Box = { width: number; height: number };

export const startView: PictureView = { x: 0, y: 0, k: 1 };
const largestScale = 8;
/** How far beyond its edges a picture moves, as a share of its size. */
const slack = 0.25;

const clamp = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));

const keepNear = ({ x, y, k }: PictureView, { width, height }: Box) => ({
  x: clamp(x, width - k * (1 + slack) * width, k * slack * width),
  y: clamp(y, height - k * (1 + slack) * height, k * slack * height),
  k,
});

export const panBy = (view: PictureView, dx: number, dy: number, box: Box) =>
  keepNear({ x: view.x + dx, y: view.y + dy, k: view.k }, box);

/** Brings a point of the picture to the middle, at `least` this zoom. */
export const centreOn = (
  { k }: PictureView,
  point: Point,
  least: number,
  box: Box,
) => {
  const scale = clamp(Math.max(k, least), 1, largestScale);
  return keepNear(
    {
      x: box.width / 2 - point.x * scale,
      y: box.height / 2 - point.y * scale,
      k: scale,
    },
    box,
  );
};

export const inView = ({ x, y, k }: PictureView, point: Point, box: Box) => {
  const left = point.x * k + x;
  const top = point.y * k + y;
  return left >= 0 && left <= box.width && top >= 0 && top <= box.height;
};

/** Scales around `point`, which stays where it is. */
export function zoomBy(
  view: PictureView,
  factor: number,
  point: Point,
  box: Box,
) {
  const k = clamp(view.k * factor, 1, largestScale);
  const by = k / view.k;
  return keepNear(
    {
      x: point.x - (point.x - view.x) * by,
      y: point.y - (point.y - view.y) * by,
      k,
    },
    box,
  );
}
