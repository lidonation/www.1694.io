import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Link from 'next/link';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, test, vi } from 'vitest';
import DirectoryDRepId from '@/components/molecules/DirectoryDRepId';
import {
  DRepHandleIdentity,
  StakeHandleIdentity,
} from '@/components/molecules/HandleIdentity';
import messages from '../../../messages/en.json';

const drepId = 'drep1y2x7w0qkegur3wwjq5mhdlwxzpt7jneu7cjay8k9qf4';
const stake = 'stake1u9x2m03xxk9e3sp773tyc5s4pl4s3yfk4m2';
const resolved = { status: 'found', handle: 'ada@drep' } as const;

function expectBefore(first: Element, second: Element) {
  expect(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
}

describe.each(['light', 'dark'])('%s theme', (theme) => {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <div data-theme={theme}>
      <NextIntlClientProvider locale="en" messages={messages}>
        {children}
      </NextIntlClientProvider>
    </div>
  );

  test('lays out one noninteractive chip after a linked published name, before ID controls', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    try {
      render(
        <DRepHandleIdentity
          name=" Ada Lovelace "
          nameHref={`/dreps/${drepId}`}
          fallback="No name provided"
          resolution={resolved}
          identifier={<DirectoryDRepId id={drepId} />}
        />,
        { wrapper },
      );
      const name = screen.getByRole('link', { name: 'Ada Lovelace' });
      const chip = screen.getByTitle('$ada@drep');
      expect(chip.closest('a, button, [tabindex]')).toBeNull();
      expectBefore(name, chip);
      const copy = screen.getByRole('button', { name: /Copy DRep ID/ });
      expectBefore(chip, copy);
      fireEvent.click(copy);
      await waitFor(() => expect(writeText.mock.calls).toEqual([[drepId]]));
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  test('uses the chip as the name only when a blank-name DRep has a usable handle', () => {
    const { rerender } = render(
      <DRepHandleIdentity
        name="  "
        fallback="No name provided"
        resolution={resolved}
        identifier={<span>{drepId}</span>}
      />,
      { wrapper },
    );
    expect(screen.queryByText('No name provided')).toBeNull();
    expectBefore(screen.getByTitle('$ada@drep'), screen.getByText(drepId));

    for (const resolution of [
      { status: 'hidden' },
      { status: 'unavailable' },
      { status: 'pending' },
      { status: 'not_found' },
      { status: 'found', handle: '' },
      { status: 'found', handle: 'not a handle' },
    ] as const) {
      rerender(
        <DRepHandleIdentity
          fallback="No name provided"
          resolution={resolution}
          identifier={<span>{drepId}</span>}
        />,
      );
      expectBefore(
        screen.getByText('No name provided'),
        screen.getByText(drepId),
      );
      expect(screen.queryByText(/^ADA Handle \$/)).toBeNull();
    }
  });

  test('puts the long subhandle before the stake link without truncating accessible text', () => {
    const handle = 'dorothy.vaughn@hidden_figure';
    render(
      <StakeHandleIdentity
        resolution={{ status: 'found', handle }}
        identifier={<Link href={`/voters/${stake}`}>{stake}</Link>}
      />,
      { wrapper },
    );
    const chip = screen.getByTitle(`$${handle}`);
    expectBefore(chip, screen.getByRole('link', { name: stake }));
    expect(chip).toHaveAttribute('dir', 'ltr');
    expect(chip).toHaveAttribute('translate', 'no');
    expect(screen.getByText(`ADA Handle $${handle}`)).toBeVisible();
    expect(screen.getByText('@hidden_figure')).toHaveClass('shrink-0');
    expect(chip.closest('a, button, [tabindex]')).toBeNull();
  });
});
