import { render } from '@testing-library/react';
import axe from 'axe-core';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { expect } from 'vitest';
import messages from '../../../../messages/en.json';

export function renderUi(
  ui: ReactElement,
  locale = 'en',
  catalog: object = messages,
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={catalog}>
      {ui}
    </NextIntlClientProvider>,
  );
}

// Every region, section and other landmark must have a distinct accessible
// name, so screen-reader landmark lists never show two identical entries.
export function expectUniqueRegionNames(container: Element) {
  const names = [
    ...container.querySelectorAll(
      'section[aria-label], section[aria-labelledby], [role=region]',
    ),
  ]
    .map((node) => {
      const labelledBy = node.getAttribute('aria-labelledby');
      if (labelledBy)
        return labelledBy
          .split(/\s+/)
          .map((id) => node.ownerDocument.getElementById(id)?.textContent)
          .join(' ')
          .trim();
      return node.getAttribute('aria-label')?.trim();
    })
    .filter((name): name is string => Boolean(name));
  expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual(
    [],
  );
}

// jsdom has no layout or colours: contrast is checked in the browser instead.
export async function expectNoAxeViolations(container: Element) {
  const { violations } = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(
    violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map((node) => node.target.join(' ')),
    })),
  ).toEqual([]);
}
