import { expect, test } from 'vitest';
import {
  messageFields,
  messageLocaleSchema,
} from '../governance-core/entity-messages/entity-message.contract';
import {
  approvalVersion,
  renderMessage,
  templates,
} from './entity-message-copy';

test('renders the spec words without modifying an interpolated value', () => {
  expect(
    renderMessage('en', 'detail_refused', {
      field: 'name',
      reason: 'Ä <date> {field}',
    }).text,
  ).toBe(
    'Name: refused. The reason, in the reviewer\'s words: "Ä <date> {field}".',
  );
});

test.each(messageLocaleSchema.options)(
  '%s supplies every key and every expected placeholder',
  (locale) => {
    for (const key of Object.keys(
      messageFields,
    ) as (keyof typeof messageFields)[]) {
      const fields = [
        ...new Set(
          Array.from(
            templates[locale][key].matchAll(/\{(\w+)\}/g),
            (match) => match[1],
          ),
        ),
      ];
      expect(fields.sort(), key).toEqual([...messageFields[key]].sort());
      expect(approvalVersion(locale, key)).toMatch(/^v1:[a-f0-9]{64}$/);
      if (locale !== 'en')
        expect(approvalVersion(locale, key)).not.toBe(
          approvalVersion('en', key),
        );
    }
  },
);
