import { describe, expect, it } from 'vitest';
import {
  byteLength,
  closeSettings,
  defaultQuestion,
  questionIssue,
  type QuestionType,
} from '@/lib/surveyBuilder';

const types = [1, 2, 3, 4, 5, 6] as const;

describe('survey builder contract', () => {
  it('counts option bytes, not UTF-16 code units', () => {
    expect(byteLength('あ'.repeat(21))).toBe(63);
    expect(byteLength('あ'.repeat(22))).toBe(66);
  });

  it.each(types)('produces buildable type %s', (type: QuestionType) => {
    const created = { ...defaultQuestion(type), prompt: 'Question?' };
    const question = {
      ...created,
      ...('options' in created && { options: ['First', 'Second'] }),
    };
    expect(questionIssue(question)).toBeUndefined();
    expect(question.type).toBe(type);
  });

  it('rejects invalid limits before advancing', () => {
    const options = ['One', 'Two'];
    const base = { prompt: 'Question?', required: true };
    expect(questionIssue({ ...base, type: 1, options: ['One'] })).toBe(
      'optionsLimit',
    );
    expect(questionIssue({ ...base, type: 2, options, min: 2, max: 1 })).toBe(
      'selectionBounds',
    );
    expect(questionIssue({ ...base, type: 3, options, min: 1, max: 3 })).toBe(
      'selectionBounds',
    );
    expect(questionIssue({ ...base, type: 4, min: 0, max: 2, step: 0 })).toBe(
      'positiveStep',
    );
    expect(questionIssue({ ...base, type: 5, options, budget: 0 })).toBe(
      'positiveBudget',
    );
    expect(
      questionIssue({
        ...base,
        type: 6,
        options,
        requireAll: true,
        scale: { kind: 'numeric', min: 1, max: 1 },
      }),
    ).toBe('scaleLimit');
    expect(
      questionIssue({
        ...base,
        type: 6,
        options,
        requireAll: true,
        scale: { kind: 'labels', labels: ['One'] },
      }),
    ).toBe('scaleLimit');
  });

  it('projects linked expiry and rejects early sealed openings', () => {
    const input = {
      current: 612,
      actionLifetime: 6,
      end: 613,
      linked: true,
      sealed: true,
      opening: '',
    };
    const linked = closeSettings(input);
    expect(linked).toMatchObject({
      end: 618,
      submission: 612,
      wire: { linked: true, sealed: {} },
    });
    expect(linked).not.toHaveProperty('wire.endEpoch');
    expect(
      closeSettings({
        ...input,
        opening: new Date(linked.closes! - 60_000).toISOString(),
      }).issue,
    ).toBe('earlyOpening');
    expect(
      closeSettings({
        ...input,
        opening: new Date(linked.closes! + 60_000).toISOString(),
      }).wire?.sealed?.revealRound,
    ).toBeGreaterThan(1);
    expect(closeSettings({ ...input, linked: false, end: 612 }).issue).toBe(
      'futureClose',
    );
  });
});
