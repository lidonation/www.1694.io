import { z } from 'zod';

export const DREP_REPLY_LIMIT = 500;

export const replyInput = z
  .object({
    text: z
      .string()
      // UTF-16 code units, matching the textarea's maxLength; z.max counts differently.
      .refine(
        (text) => text.length <= DREP_REPLY_LIMIT,
        `Reply cannot exceed ${DREP_REPLY_LIMIT} characters`,
      )
      .regex(/\S/, 'Reply cannot be blank')
      .refine(
        (text) => !text.includes('\0'),
        'Reply cannot contain null characters',
      ),
  })
  .strict();
export type ReplyInput = z.infer<typeof replyInput>;

export const replyId = z.uuid();
export const replyPage = z
  .string()
  .regex(/^[1-9]\d{0,5}$/)
  .transform(Number)
  .optional()
  .transform((value) => value ?? 1);

export interface Reply {
  id: string;
  text: string;
}

export interface RecordReply extends Reply {
  action: string;
  title: string | null;
}

export interface ReplyPage {
  replies: RecordReply[];
  hasMore: boolean;
}
