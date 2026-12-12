import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, test } from 'vitest';
import { ProfileDetails } from '@/components/profiles/ProfileDetails';
import { VoterTarget } from '@/components/voters/VoterTarget';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import ja from '../../../messages/ja.json';
import zh from '../../../messages/zh.json';

const name = '山田 Amina Nguyễn';
describe.each(Object.entries({ en, de, sw, vi, ja, zh }))(
  '%s original-language text',
  (locale, messages) => {
    test('statements and reference labels retain their text and declared or unknown language', () => {
      render(
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ProfileDetails
            state={{
              kind: 'present',
              body: {
                objectives: { '@value': 'Elimu kwa wote', '@language': 'sw' },
                motivations: 'Original untagged statement',
                custom: { '@value': 'Thông tin riêng', '@language': 'vi' },
                references: [
                  {
                    label: { '@value': '私のサイト', '@language': 'ja' },
                    uri: 'https://example.org',
                  },
                ],
              },
            }}
          />
        </NextIntlClientProvider>,
      );
      for (const [text, language] of [
        ['Elimu kwa wote', 'sw'],
        ['Original untagged statement', ''],
        ['Thông tin riêng', 'vi'],
        ['私のサイト', 'ja'],
      ]) {
        const element = screen.getByText(text).closest('[translate="no"]');
        expect(element, text).not.toBeNull();
        expect(element, text).toHaveAttribute('lang', language);
      }
      expect(
        screen.getByRole('heading', {
          name: messages.profilePublic.objectives,
        }),
      ).not.toHaveAttribute('translate', 'no');
    });
    test('table controls use the interface language while quoted cells retain their source language', () => {
      render(
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ProfileDetails
            state={{
              kind: 'present',
              body: {
                objectives: {
                  '@value': '| Somo | Jibu |\n| --- | --- |\n| Elimu | Wote |',
                  '@language': 'sw',
                },
              },
            }}
          />
        </NextIntlClientProvider>,
      );
      expect(
        screen.getByRole('region', { name: messages.profileStates.tableLabel }),
      ).toHaveAttribute('lang', locale);
      expect(screen.getByRole('table')).toHaveAttribute('lang', 'sw');
    });
    test('voter target names remain authored while automatic labels use the interface language', () => {
      const { rerender } = render(
        <NextIntlClientProvider locale={locale} messages={messages}>
          <VoterTarget
            row={{ drep_id: 'drep1test', drep_name: name, is_current: true }}
          />
        </NextIntlClientProvider>,
      );
      expect(screen.getByText(name)).toHaveAttribute('translate', 'no');
      expect(screen.getByText(name)).toHaveAttribute('lang', '');
      rerender(
        <NextIntlClientProvider locale={locale} messages={messages}>
          <VoterTarget
            row={{ drep_id: 'drep_always_abstain', is_current: true }}
          />
        </NextIntlClientProvider>,
      );
      expect(screen.getByText(messages.voter.abstain)).not.toHaveAttribute(
        'translate',
        'no',
      );
    });
  },
);
