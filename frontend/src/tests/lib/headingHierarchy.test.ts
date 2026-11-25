import { expect, test } from 'vitest';
import { headingViolations } from '../../../cypress/support/headingHierarchy';

function check(html: string, documentContent = false) {
  const root = document.createElement('div');
  root.innerHTML = html;
  return headingViolations(root, documentContent);
}

test('accepts semantic order, including an undrawn tab h2', () => {
  expect(
    check('<h1>Name</h1><h2 class="sr-only">Profile</h2><h3>Details</h3>'),
  ).toEqual([]);
});
test('rejects missing or duplicated h1, skipped levels and page h4', () => {
  expect(check('<h2>Title</h2>')).not.toEqual([]);
  expect(check('<h1>Title</h1><h1>Again</h1>')).not.toEqual([]);
  expect(check('<h1>Title</h1><h3>Skipped</h3>')).not.toEqual([]);
  expect(check('<h1>Title</h1><h2>A</h2><h3>B</h3><h4>C</h4>')).not.toEqual([]);
});
test('allows document headings only for the CIP document exception', () => {
  expect(check('<h1>CIP</h1><h2>A</h2><h3>B</h3><h4>C</h4>', true)).toEqual([]);
});
test.each([1, 2, 3])(
  'starts independently ranked user content at h4 after page h%i',
  (depth) => {
    const page = Array.from(
      { length: depth },
      (_, i) => `<h${i + 1}>Page</h${i + 1}>`,
    ).join('');
    expect(
      check(
        `${page}<div data-user-content><h4>First</h4><h5>Second</h5><h6>Deep</h6></div>`,
      ),
    ).toEqual([]);
  },
);
test('rejects incorrectly ranked or unmarked user headings', () => {
  expect(
    check('<h1>Page</h1><div data-user-content><h5>First</h5></div>'),
  ).not.toEqual([]);
  expect(
    check('<h1>Page</h1><div data-user-content><h4>A</h4><h6>B</h6></div>'),
  ).not.toEqual([]);
  expect(
    check('<h1>Page</h1><div data-user-content><h2>User heading</h2></div>'),
  ).not.toEqual([]);
});
test('requires a dialog title h2 and its accessible label without changing the page outline', () => {
  expect(
    check(
      '<h1>Page</h1><div role="dialog" aria-labelledby="title"><h2 id="title">Confirm</h2></div>',
    ),
  ).toEqual([]);
  expect(
    check('<h1>Page</h1><div role="dialog"><h1>Wrong</h1></div>'),
  ).not.toEqual([]);
  expect(
    check('<h1>Page</h1><div role="dialog"><h2>Unlabelled</h2></div>'),
  ).not.toEqual([]);
});
test('ignores markup removed from the accessibility tree, but not visually hidden headings', () => {
  expect(
    check(
      '<h1>Page</h1><div hidden><h4>Hidden</h4></div><h2 class="sr-only">Tab</h2>',
    ),
  ).toEqual([]);
});

test('ignores closed native dialogs and their titles', () => {
  expect(check('<h1>Page</h1><dialog><h1>Closed dialog</h1></dialog>')).toEqual(
    [],
  );
  expect(
    check('<h1>Page</h1><dialog open><h1>Open dialog</h1></dialog>'),
  ).not.toEqual([]);
});
