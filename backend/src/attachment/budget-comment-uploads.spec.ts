import { describe, expect, it } from 'vitest';
import { verifyBudgetComment } from './budget-comment-uploads';
const target = {
  source: 'https://govtool.test/api',
  proposalId: '12',
  parentId: '3',
  content: '# Source ![image](/attachments/files/a)',
};
const receipt = (patch: object = {}) => ({
  data: {
    id: 8,
    attributes: {
      bd_proposal_id: 12,
      comment_parent_id: 3,
      comment_text: target.content,
      ...patch,
    },
  },
});
describe('verified external comment provenance', () => {
  it('accepts only the returned proposal, parent and unchanged source', () => {
    expect(verifyBudgetComment(receipt(), target)).toEqual({
      ...target,
      externalId: '8',
    });
    for (const patch of [
      { bd_proposal_id: 13 },
      { comment_parent_id: 4 },
      { comment_text: 'changed' },
      { bd_proposal_id: null },
    ])
      expect(() => verifyBudgetComment(receipt(patch), target)).toThrow();
  });
  it('normalizes absent root parents but refuses a receipt for a reply', () => {
    expect(
      verifyBudgetComment(receipt({ comment_parent_id: null }), {
        ...target,
        parentId: null,
      }).parentId,
    ).toBeNull();
    expect(() =>
      verifyBudgetComment(receipt(), { ...target, parentId: null }),
    ).toThrow();
  });
  it('refuses malformed success, unsafe identifiers and missing source', () => {
    for (const value of [
      {},
      { data: { id: -1, attributes: {} } },
      { data: { id: {}, attributes: {} } },
    ])
      expect(() => verifyBudgetComment(value, target)).toThrow();
    expect(() =>
      verifyBudgetComment(receipt(), { ...target, source: '' }),
    ).toThrow();
  });
});
