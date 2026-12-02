import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { z } from 'zod';
import { NOTES_FOOTER_ENABLED } from '@/components/layout/footer';

const checkIds = [
  'footer',
  'reader-matrix',
  'navigation-restoration',
  'paging-recovery',
  'session-invalidation',
  'board-parity',
  'prototype',
  'keyboard-screen-reader',
  'contrast-targets-motion-zoom',
  'built-seo-privacy',
  'pagination-extraction',
  'advertised-destinations',
] as const;
const locales = ['en', 'de', 'ja', 'sw', 'vi', 'zh'] as const;
const sha = z.string().regex(/^[a-f0-9]{40}$/);
const check = z.strictObject({
  id: z.enum(checkIds),
  status: z.enum(['pass', 'fail', 'blocked', 'not-run']),
  reason: z.string().min(1),
  evidence: z.array(z.string().min(1)).min(1),
});
const schema = z.strictObject({
  issue: z.literal('voltaire/www.1694.io#410'),
  testedRevision: sha,
  browserBuildRevision: sha,
  frontendTree: sha,
  refreshedTarget: sha,
  observedAt: z.iso.datetime(),
  environment: z.string().min(1),
  localResults: z.strictObject({
    frontend: z.number().int().nonnegative(),
    backendUnitSql: z.number().int().nonnegative(),
    backendHttp: z.number().int().nonnegative(),
    queue: z.number().int().nonnegative(),
    browser: z.number().int().nonnegative(),
    browserSkips: z.number().int().nonnegative(),
    browserRetries: z.number().int().nonnegative(),
    deployed: z.boolean(),
    remoteCi: z.string().min(1),
  }),
  verificationBundle: z.url(),
  checks: z.array(check),
  languageReviews: z.array(
    z.strictObject({
      locale: z.enum(locales),
      reviewer: z.string().nullable(),
      reviewedAt: z.iso.datetime().nullable(),
      status: z.enum(['approved', 'pending']),
      corrections: z.string().nullable(),
    }),
  ),
});

function releaseRecord() {
  return schema.parse(
    JSON.parse(
      readFileSync(
        join(
          __dirname,
          '../../../../docs/specs/ui-ux/evidence/410-global-notes-release.json',
        ),
        'utf8',
      ),
    ),
  );
}

test('the release record accounts for every mandatory check and all six language reviewers', () => {
  const record = releaseRecord();
  expect(record.checks.map(({ id }) => id).sort()).toEqual(
    [...checkIds].sort(),
  );
  expect(record.languageReviews.map(({ locale }) => locale).sort()).toEqual(
    [...locales].sort(),
  );
  for (const review of record.languageReviews) {
    if (review.status === 'approved') {
      expect(review.reviewer?.trim()).toBeTruthy();
      expect(review.reviewedAt).not.toBeNull();
      expect(review.corrections?.trim()).toBeTruthy();
    }
  }
});

test('the real footer flag cannot activate with a blocked check or unapproved language', () => {
  const record = releaseRecord();
  const blockers = [
    ...record.checks
      .filter(({ status }) => status !== 'pass')
      .map(({ id }) => id),
    ...record.languageReviews
      .filter(({ status }) => status !== 'approved')
      .map(({ locale }) => `language:${locale}`),
  ];
  expect(NOTES_FOOTER_ENABLED ? blockers : []).toEqual([]);
});
