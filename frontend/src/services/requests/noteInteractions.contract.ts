import { z } from 'zod';
import type { UploadReceipt } from '../../../../backend/src/attachment/upload-contract';

export const noteReactionKinds = [
  'like',
  'thumbsup',
  'thumbsdown',
  'rocket',
] as const;
export type NoteReactionKind = (typeof noteReactionKinds)[number];
export const reactionSchema = z.object({
  type: z.enum(noteReactionKinds),
  voter: z.string(),
});
export type NoteReaction = z.infer<typeof reactionSchema>;
export type ResponseIdentity = {
  isAuthor: boolean;
  claimedProfile: { id: number; voterId: string } | null;
};
export type NoteResponse = {
  id: number;
  parentId: number;
  parentEntity: 'note' | 'comment';
  voter: string;
  content: string;
  createdAt: string;
  uploads: UploadReceipt[];
  reactions: NoteReaction[];
  comments: NoteResponse[];
  identity?: ResponseIdentity;
};
export type NoteResponsePage = {
  comments: NoteResponse[];
  total: number;
  nextOffset: number | null;
};
