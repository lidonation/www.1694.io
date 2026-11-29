import { renderHook } from '@testing-library/react';
import { NextIntlClientProvider, createTranslator } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, test } from 'vitest';
import { useProfileValidationMessage } from '@/hooks/useProfileValidationMessage';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import ja from '../../../messages/ja.json';
import zh from '../../../messages/zh.json';

describe.each(Object.entries({ en, de, sw, vi, ja, zh }))(
  '%s profile validation',
  (locale, messages) => {
    test('form, JSON-LD and Review share localized errors without exposing parser diagnostics', () => {
      const { result } = renderHook(useProfileValidationMessage, {
        wrapper: ({ children }: { children: ReactNode }) => (
          <NextIntlClientProvider locale={locale} messages={messages}>
            {children}
          </NextIntlClientProvider>
        ),
      });
      const t = createTranslator({ locale, messages });
      for (const [source, key, values] of [
        ['Profile name is required', 'profileEdit.requiredName', {}],
        ['Invalid email address', 'profileEdit.invalidEmail', {}],
        [
          'Enter a receiving payment address for the current network',
          'profileEdit.invalidPayment',
          {},
        ],
        [
          'Use an absolute https:// or ipfs:// URL without credentials',
          'profileEdit.invalidUrl',
          {},
        ],
        ['Link label is required', 'profileEdit.requiredLink', {}],
        [
          'Use at most 7 links of each kind',
          'profileEdit.maxLinks',
          { max: 7 },
        ],
        [
          'Must be at most 200 UTF-16 characters',
          'profileEdit.maxText',
          { max: 200 },
        ],
        ['Choose a JPG or PNG image', 'profileEdit.imageType', {}],
        [
          'Image must be at most 2000000 bytes',
          'profileEdit.imageSize',
          { max: 2 },
        ],
        ['Must not be blank', 'profileMetadata.requiredValue', {}],
        [
          'Metadata must be at most 16384 UTF-8 bytes',
          'profileMetadata.maxDocument',
          { max: 16384 },
        ],
        [
          'Signing material cannot be kept in a local profile draft.',
          'profileMetadata.signingMaterial',
          {},
        ],
        [
          'Document is too deeply nested or cannot be serialized as JSON',
          'profileMetadata.tooDeep',
          {},
        ],
        [
          'Invalid JSON at line 3: engine-specific diagnostics',
          'profileMetadata.invalidJson',
          { line: 3 },
        ],
        ['Invalid input: expected object', 'profileEdit.invalidValue', {}],
      ] as const)
        expect(result.current(source), source).toBe(t(key, values));
      expect(result.current('parser-specific text', 2)).toBe(
        t('profileMetadata.invalidJson', { line: 2 }),
      );
      expect(result.current(messages.profileEdit.saveFailed)).toBe(
        messages.profileEdit.saveFailed,
      );
      expect(result.current(messages.profileMetadata.invalidExtra)).toBe(
        messages.profileMetadata.invalidExtra,
      );
    });
  },
);
