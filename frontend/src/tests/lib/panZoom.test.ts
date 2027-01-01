import { expect, test } from 'vitest';
import { panBy, startView, zoomBy } from '@/lib/panZoom';

const box = { width: 1200, height: 720 };

test('a zoom keeps the point under the pointer, and stays between its limits', () => {
  const point = { x: 300, y: 200 };
  const near = zoomBy(startView, 2, point, box);
  expect(near).toEqual({ x: -300, y: -200, k: 2 });
  expect(zoomBy(near, 0.5, point, box)).toEqual(startView);
  expect(zoomBy(startView, 0.5, point, box).k).toBe(1);
  expect(zoomBy(near, 100, point, box).k).toBe(8);
});

test('the picture cannot be lost: a quarter beyond its edges is the furthest', () => {
  expect(panBy(startView, 5000, -5000, box)).toEqual({ x: 300, y: -180, k: 1 });
  expect(panBy({ ...startView, k: 2 }, -5000, 5000, box)).toEqual({
    x: -1800,
    y: 360,
    k: 2,
  });
});
