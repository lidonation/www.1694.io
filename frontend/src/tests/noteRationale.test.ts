import { expect, test } from 'vitest';
import { copyNoteText } from '@/lib/noteRationale';

test('copies Markdown source, excluding inline, nested and reference images', () => {
  expect(
    copyNoteText(
      '## Why\n\n**Yes** ![private](https://api/files/a(b).png)\n\n![ref][x]\n\n[x]: https://api/private.png',
    ),
  ).toEqual({
    text: '## Why\n\n**Yes**',
    imagesRemoved: 2,
  });
});
test('converts legacy HTML without tags, images, scripts or executable URLs', () => {
  const result = copyNoteText(
    '<h2>Why</h2><p><strong>Yes</strong> <em>now</em> <a href="https://example.com">read</a></p><ul><li>one</li><li>two</li></ul><img src="private"><script>secret()</script>',
  );
  expect(result.imagesRemoved).toBe(1);
  expect(result.text).toContain('## Why');
  expect(result.text).toContain('**Yes** *now* [read](https://example.com/)');
  expect(result.text).toContain('- one\n- two');
  expect(result.text).not.toMatch(/<|private|secret/);
});
test('an images-only source has no publishable text', () => {
  expect(copyNoteText('![](private)')).toEqual({ text: '', imagesRemoved: 1 });
});

test('Markdown hard breaks and image syntax inside code survive unchanged', () => {
  const text =
    'Line one  \nLine two\n\n`![x](private)`\n\n```html\n<img src="literal">\n```';
  expect(copyNoteText(text)).toEqual({ text, imagesRemoved: 0 });
  const mixed = '`![x](private)`\n\n![x](private)';
  expect(copyNoteText(mixed)).toEqual({
    text: '`![x](private)`',
    imagesRemoved: 1,
  });
});
test('legacy text cannot introduce Markdown images, links or executable markup', () => {
  const result = copyNoteText(
    '<p>![secret](private) &lt;script&gt;literal&lt;/script&gt;</p><ol><li>one</li><li>two</li></ol>',
  );
  expect(result.text).toContain('1. one\n2. two');
  expect(result.text).toContain('\\!\\[secret\\]');
  expect(result.imagesRemoved).toBe(0);
});

test('removes multiline image reference addresses and titles as well as the image token', () => {
  expect(
    copyNoteText(
      'Before\n\n![photo][pic]\n\n[pic]:\n  <https://private.example/file.png>\n  "Private image"',
    ),
  ).toEqual({ text: 'Before', imagesRemoved: 1 });
});

test('inline HTML inside Markdown converts as one run instead of stray emphasis markers', () => {
  expect(copyNoteText('Hello <b>bold</b> and <i>soft</i> world')).toEqual({
    text: 'Hello **bold** and *soft* world',
    imagesRemoved: 0,
  });
  expect(
    copyNoteText('- item <strong>one</strong> <img src="private">\n- two'),
  ).toEqual({ text: '- item **one**\n- two', imagesRemoved: 1 });
});

test('dollar sequences in code and converted HTML are copied literally', () => {
  const code = "Run `echo $$ $&` now\n\n```sh\necho $1 $& $` $'\n```";
  expect(copyNoteText(code)).toEqual({ text: code, imagesRemoved: 0 });
  expect(copyNoteText('<p>Costs $& $$5</p>').text).toBe('Costs $& $$5');
});

test('legacy link text with brackets cannot break out of the link label', () => {
  expect(
    copyNoteText('<p><a href="https://example.com">a]b</a></p>').text,
  ).toBe('[a\\]b](https://example.com/)');
});

test('inline HTML and images inside Markdown tables are converted per cell', () => {
  expect(
    copyNoteText('| a | b |\n|---|---|\n| <b>x</b> | ![i](private) |'),
  ).toEqual({ text: '| a | b |\n|---|---|\n| **x** |  |', imagesRemoved: 1 });
});
