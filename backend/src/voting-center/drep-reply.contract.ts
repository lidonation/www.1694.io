import { z } from 'zod';

export const DREP_REPLY_LIMIT = 500;

export const replyInput = z
  .object({
    text: z
      .string()
      .refine(
        (text) => text.length <= DREP_REPLY_LIMIT,
        'Reply cannot exceed 500 characters',
      )
      .refine((text) => /\S/.test(text) && !text.includes('\0')),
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
