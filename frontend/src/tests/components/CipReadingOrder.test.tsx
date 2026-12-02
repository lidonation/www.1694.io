import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import CipReader from '@/components/1694.io/CipReader';

it('reads the source card immediately after the title, then contents and document as specified at large desktop', () => {
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <CipReader
        state={{
          kind: 'ready',
          stale: false,
          document: {
            markdown: '## Abstract\n\nDocument text.',
            title: 'CIP-1694',
            status: 'Active',
            created: '2022-11-18',
            commit: 'a'.repeat(40),
            changedAt: '2026-11-01T12:00:00Z',
            fetchedAt: '2026-11-27T12:00:00Z',
          },
        }}
        history={
          <section>
            <h2 id="history-of-the-conversation">History</h2>
            <a href="#abstract">Last reading link</a>
          </section>
        }
      />
    </NextIntlClientProvider>,
  );
  const contents = container.querySelector('.cip-contents')!;
  const body = container.querySelector('.cip-body')!;
  const source = container.querySelector('[data-cip-source]')!;
  expect(
    contents.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  const head = container.querySelector('.cip-head')!;
  expect(
    head.compareDocumentPosition(source) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    source.compareDocumentPosition(contents) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});
