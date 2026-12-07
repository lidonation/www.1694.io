import { z } from 'zod';
import { actionTypes } from '@/lib/governanceActionParams';

export const CHECKLIST_COMMENT_LIMIT = 200;
export const checklistMarks = ['yes', 'no', 'unsure'] as const;
export type ChecklistActionType = (typeof actionTypes)[number];

export const checklistDraftSchema = z.object({
  version: z.number().int().positive(),
  actionType: z.enum(actionTypes),
  include: z.boolean(),
  answers: z.record(
    z.string().regex(/^[a-z][a-z.-]+$/),
    z.object({ mark: z.enum(checklistMarks).nullable(), comment: z.string() }),
  ),
});
export type ChecklistDraft = z.infer<typeof checklistDraftSchema>;

export type ChecklistCitation =
  | {
      article: 'I' | 'II' | 'III';
      section: number;
      clause?: number;
      endClause?: number;
    }
  | {
      appendix: 'I';
      section: string;
      guardrail?: string;
      through?: string;
      distinct?: boolean;
    };

export type ChecklistItem = {
  id: string;
  message: string;
  citations: readonly ChecklistCitation[];
};
