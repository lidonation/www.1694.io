// @vitest-environment node

import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const components = new URL('../../components/', import.meta.url);

test('note readers, forms and Preview do not use the legacy content processors', () => {
  const readers = readdirSync(new URL('dreps/notes/', components))
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => `dreps/notes/${name}`);
  const forms = ['molecules', 'organisms'].flatMap((directory) =>
    readdirSync(new URL(`${directory}/`, components))
      .filter((name) => /Note.*Form\.tsx$/.test(name))
      .map((name) => `${directory}/${name}`),
  );
  for (const file of [...readers, ...forms, 'editor/RichTextEditor.tsx']) {
    expect(readFileSync(new URL(file, components), 'utf8'), file).not.toMatch(
      /DisplayParsedContent|processContent|dangerouslySetInnerHTML/,
    );
  }
});
