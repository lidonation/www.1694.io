import { describe, expect, it } from 'vitest';
import {
  disputeBodySchema,
  disputeSubjects,
  closeDisputeSchema,
  escapeDisputeText,
} from './entity-disputes.contract';
const body = {
  subject: 'wrong_detail',
  text: 'The date is wrong; check the announcement.',
  email: 'person@example.org',
};
describe('private plain-text dispute contract', () => {
  it('accepts precisely the five subjects and strips untrusted identity/state', () => {
    expect(disputeSubjects).toHaveLength(5);
    for (const subject of disputeSubjects)
      expect(
        disputeBodySchema.parse({
          ...body,
          subject,
          stakeKey: 'forged',
          state: 'closed',
        }),
      ).toEqual({ ...body, subject });
    expect(
      disputeBodySchema.safeParse({ ...body, subject: 'accusation' }).success,
    ).toBe(false);
  });
  it('bounds text/contact, preserves text literally and refuses invalid or blank values', () => {
    for (const invalid of [
      { text: '' },
      { text: ' \n ' },
      { text: 'a'.repeat(10001) },
      { text: 'null\u0000byte' },
      { text: 'bad\ud800' },
      { email: 'not-an-email' },
      { email: 'a@b\n.org' },
    ])
      expect(disputeBodySchema.safeParse({ ...body, ...invalid }).success).toBe(
        false,
      );
    expect(
      disputeBodySchema.parse({
        ...body,
        text: '  <script>alert("x")</script> & **text**\n',
      }).text,
    ).toBe('  <script>alert("x")</script> & **text**\n');
    expect(
      disputeBodySchema.safeParse({ ...body, text: 'a'.repeat(10000) }).success,
    ).toBe(true);
  });
  it('closes with or without a change, words required either way', () => {
    for (const changed of [true, false])
      expect(
        closeDisputeSchema.parse({ changed, words: 'Checked the record.' }),
      ).toEqual({ changed, words: 'Checked the record.' });
    expect(
      closeDisputeSchema.safeParse({ changed: true, words: ' \n' }).success,
    ).toBe(false);
    expect(closeDisputeSchema.safeParse({ changed: false }).success).toBe(
      false,
    );
    expect(closeDisputeSchema.safeParse({ words: 'No change.' }).success).toBe(
      false,
    );
    expect(
      closeDisputeSchema.safeParse({ changed: 'yes', words: 'No change.' })
        .success,
    ).toBe(false);
  });
  it('escapes rather than interpreting markup, including seeded arbitrary text', () => {
    expect(escapeDisputeText('<b title="x">&\'</b>')).toBe(
      '&lt;b title=&quot;x&quot;&gt;&amp;&#39;&lt;/b&gt;',
    );
    let seed = 509;
    for (let i = 0; i < 200; i++) {
      let text = '';
      for (let j = 0; j < 30; j++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        text += 'abc<>\'"&😀'[seed % 10];
      }
      expect(escapeDisputeText(text)).not.toMatch(/[<>"']/);
    }
  });
});
