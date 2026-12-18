import { expect, test } from 'vitest';
import { actionTypes } from '@/lib/governanceActionParams';
import {
  readRationaleDraft,
  saveRationaleDraft,
} from '@/lib/votingCenterRationale';
import { constitutionChecklistV1 } from './constitutionChecklist.v1';
import {
  checklistItems,
  citationFragment,
  citationRange,
} from './constitutionChecklist';

const counts = [10, 7, 8, 6, 5, 4, 3];
test.each(actionTypes.map((type, i) => [type, counts[i]] as const))(
  'loads the three common questions and the specific list for %s',
  (type, count) => {
    const items = checklistItems(constitutionChecklistV1, type);
    expect(items).toHaveLength(count);
    expect(items.slice(0, 3)).toEqual(constitutionChecklistV1.common);
    expect(new Set(items.map(({ id }) => id)).size).toBe(count);
    expect(
      items
        .flatMap(({ citations }) => citations)
        .every((citation) =>
          /^(article|appendix)-[a-z]+-(section-)?[0-9-]+$/.test(
            citationFragment(citation),
          ),
        ),
    ).toBe(true);
  },
);

test('a section range widens to its last section; a guardrail range stays in its section', () => {
  expect(
    citationRange({ appendix: 'I', section: '2.1', through: '2.5' }),
  ).toEqual({
    from: 'appendix-i-2-1',
    to: 'appendix-i-2-5',
  });
  expect(
    citationRange({
      appendix: 'I',
      section: '3',
      guardrail: 'TREASURY-01a',
      through: 'TREASURY-02a',
    }),
  ).toEqual({ from: 'appendix-i-3', to: undefined });
  expect(citationRange({ article: 'II', section: 6 })).toEqual({
    from: 'article-ii-section-6',
    to: undefined,
  });
});

test('keeps a checklist even before any rationale text, isolated to the draft scope', () => {
  const scope = { network: 1, actionRef: 'action', credential: 'drep' };
  const draft = {
    text: '',
    privateSource: false,
    publication: null,
    checklist: {
      version: 1,
      actionType: 'info',
      include: false,
      answers: { 'common.anchor': { mark: 'yes', comment: 'Checked.' } },
    },
  } as const;
  expect(saveRationaleDraft(scope, draft)).toBe(true);
  expect(readRationaleDraft(scope)).toEqual(draft);
  expect(readRationaleDraft({ ...scope, network: 0 })).toBeNull();
  expect(readRationaleDraft({ ...scope, credential: 'other' })).toBeNull();
  expect(readRationaleDraft({ ...scope, actionRef: 'other' })).toBeNull();
});

test('all six catalogs translate the checklist and its marked-item format', async () => {
  const { createTranslator } = await import('next-intl');
  const en = (await import('../../../messages/en.json')).default.votingCenter
    .checklist;
  for (const locale of ['en', 'de', 'ja', 'sw', 'vi', 'zh']) {
    const messages = (await import(`../../../messages/${locale}.json`)).default;
    const checklist = messages.votingCenter.checklist;
    expect(Object.keys(checklist).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(checklist.questions).sort()).toEqual(
      Object.keys(en.questions).sort(),
    );
    const t = createTranslator({
      locale,
      messages,
      namespace: 'votingCenter.checklist',
      onError: (error) => {
        throw error;
      },
    });
    expect(
      t('withComment', {
        line: t('line', {
          mark: t('mark.unsure'),
          question: t('questions.common-anchor'),
          citations: t('article', { article: 'II', section: '6.1' }),
        }),
        comment: 'Example comment',
      }),
    ).toContain('Example comment');
  }
});
