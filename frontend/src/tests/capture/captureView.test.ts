import { afterEach, expect, test, vi } from 'vitest';
import { captureView } from '@/capture/captureView';
import { visibleKeys } from '@/capture/visibleKeys';
afterEach(() => vi.restoreAllMocks());
const records = [
  { locale: 'en', key: 'noteDetail.note', text: 'Background note' },
  { locale: 'en', key: 'noteDelete.title', text: 'Delete this note?' },
  { locale: 'en', key: 'noteDelete.warning', text: 'Clipped consequence' },
];
function rectangles() {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const top = this.id === 'clipped' ? 2000 : 20;
      return {
        x: 10,
        y: top,
        top,
        bottom: top + 40,
        left: 10,
        right: 210,
        width: 200,
        height: 40,
        toJSON: () => ({}),
      };
    },
  );
}
test('modal captures use a viewport and only associate exposed modal text, never background or clipped text', () => {
  document.body.innerHTML =
    '<h1>Background note</h1><div role="dialog"><h2>Delete this note?</h2><p id="clipped">Clipped consequence</p></div>';
  rectangles();
  const view = captureView(document);
  expect(view.capture).toBe('viewport');
  expect(visibleKeys(document, records, view.isVisible)).toEqual([
    'noteDelete.title',
  ]);
});
test('ordinary captures keep full-page visible text below the viewport', () => {
  document.body.innerHTML =
    '<h1>Background note</h1><p id="clipped">Clipped consequence</p>';
  rectangles();
  const view = captureView(document);
  expect(view.capture).toBe('fullPage');
  expect(visibleKeys(document, records, view.isVisible)).toEqual([
    'noteDelete.warning',
    'noteDetail.note',
  ]);
});
