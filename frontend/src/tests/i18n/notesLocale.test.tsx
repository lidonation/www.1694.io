import { render, screen } from '@testing-library/react';
import { test, expect } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { NoteDraftStatus } from '@/components/dreps/notes/NoteDraftStatus';
import { getLocaleMessages } from '@/i18n/messages';
import { noteDetailMetadata } from '@/lib/noteDetailPage';
import { locales } from '@/constants/locales';
test.each(locales.variants)(
  '%s renders the selected Notes catalog and draft status',
  async (locale) => {
    const messages = await getLocaleMessages(locale);
    const draft = messages.noteDraft as Record<string, string>;
    render(
      <NextIntlClientProvider
        locale={locale}
        messages={messages}
        timeZone="UTC"
      >
        <NoteDraftStatus
          restoredAt={null}
          state="saved"
          onDiscard={async () => {}}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(draft.draft)).toBeVisible();
  },
);

test.each(locales.variants)(
  '%s metadata keeps unavailable reasons indistinguishable and translates the UI description',
  async (locale) => {
    const messages = await getLocaleMessages(locale);
    const detail = messages.noteDetail as Record<string, string>;
    const unavailable = await noteDetailMetadata(locale, 'drep1author', '7', {
      status: 'unavailable',
    });
    const failed = await noteDetailMetadata(locale, 'drep1author', '7', {
      status: 'failed',
    });
    expect(unavailable).toEqual(failed);
    expect(unavailable.description).toBe(detail.source);
    expect(unavailable.title).toEqual({ absolute: `${detail.note} | 1694.io` });
  },
);
