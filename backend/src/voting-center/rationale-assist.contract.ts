import { z } from 'zod';
import { aiProviderId } from '../ai/ai-provider';

import { openRouterModelId } from '../ai/openrouter-catalog';

export const ASSIST_SUMMARY_LIMIT = 1_500;
export const ASSIST_COMMENT_LIMIT = 200;
const role = z.enum(['drep', 'committee']).default('drep');

export const aiConnectionQuery = z.object({
  role,
  credential: z.string().min(1).max(200),
});
export type AiOwner = z.infer<typeof aiConnectionQuery>;

export const aiAuthorization = aiConnectionQuery.extend({
  callbackUrl: z.string().url().max(2_000),
  /** base64url SHA-256 of the verifier: 43 characters. */
  codeChallenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  state: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
});
export type AiAuthorization = z.infer<typeof aiAuthorization>;

export const aiConnect = aiConnectionQuery.extend({
  code: z.string().min(1).max(2_000),
  codeVerifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/),
});
export type AiConnect = z.infer<typeof aiConnect>;

export const rationaleAssistRequest = aiConnectionQuery.extend({
  provider: aiProviderId,
  model: openRouterModelId.optional(),
  /** BCP 47 tag of the language to write in. */
  locale: z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/),
  /** The checklist's Constitution anchor, so the reply cites the same text. */
  constitutionHash: z.string().regex(/^[a-f0-9]{64}$/),
  items: z
    .array(
      z.object({
        id: z
          .string()
          .regex(/^[a-z][a-z.-]+$/)
          .max(80),
        question: z.string().min(1).max(500),
        /** Constitution section slugs, such as `article-ii-section-6` or `appendix-i-3`. */
        sections: z
          .array(
            z
              .string()
              .regex(/^(?:article|appendix)-[a-z0-9-]+$/)
              .max(60),
          )
          .max(6),
      }),
    )
    .min(1)
    .max(40),
});
export type RationaleAssistRequest = z.infer<typeof rationaleAssistRequest>;

export const PROPOSAL_ANSWER_LIMIT = 4_000;
const proposalQuestion = z.string().trim().min(1).max(800);
export const proposalChatReply = z.object({ answer: z.string().trim().min(1) });
export const proposalChatRequest = aiConnectionQuery.extend({
  provider: aiProviderId,
  model: openRouterModelId.optional(),
  locale: rationaleAssistRequest.shape.locale,
  question: proposalQuestion,
  history: z
    .array(
      z.object({
        question: proposalQuestion,
        answer: z.string().trim().min(1).max(PROPOSAL_ANSWER_LIMIT),
      }),
    )
    .max(6),
});
export type ProposalChatRequest = z.infer<typeof proposalChatRequest>;

export const assistMark = z.enum(['yes', 'no', 'unsure']);

/** What the model must return; the service checks it again before anyone sees it. */
export const rationaleAssistReply = z.object({
  summary: z.string().trim().min(1),
  checklist: z.array(
    z.object({ id: z.string(), mark: assistMark, comment: z.string() }),
  ),
});

export interface RationaleAssist {
  summary: string;
  checklist: Record<
    string,
    { mark: z.infer<typeof assistMark>; comment: string }
  >;
}
