import { z } from 'zod';
import { uploadReceiptSchema as upload } from './uploadReceiptSchema';
import { urls } from '@/constants/urls';
import { endSession, sessionGeneration } from '@/auth/sessionState';
import {
  reactionSchema,
  type NoteResponse,
  type NoteResponsePage,
  type NoteReactionKind,
} from './noteInteractions.contract';

const responseSchema: z.ZodType<NoteResponse> = z.lazy(() =>
  z.object({
    id: z.int().positive(),
    parentId: z.int().positive(),
    parentEntity: z.enum(['note', 'comment']),
    voter: z.string(),
    content: z.string(),
    createdAt: z.iso.datetime(),
    uploads: z.array(upload).default([]),
    reactions: z.array(reactionSchema).default([]),
    comments: z.array(responseSchema).default([]),
    identity: z
      .object({
        isAuthor: z.boolean(),
        claimedProfile: z
          .object({ id: z.int().positive(), voterId: z.string() })
          .nullable(),
      })
      .optional(),
  }),
) as z.ZodType<NoteResponse>;
const page = z.object({
  comments: z.array(responseSchema),
  total: z.int().nonnegative(),
  nextOffset: z.int().positive().nullable(),
});
export class InteractionError extends Error {
  constructor(public status: number) {
    super(`Note interaction failed (${status})`);
  }
}
async function request(
  path: string,
  body?: object,
  signal?: AbortSignal,
): Promise<unknown> {
  const generation = sessionGeneration();
  if (body && generation === null) throw new InteractionError(401);
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/${path}`,
    {
      method: body ? 'POST' : 'GET',
      credentials: generation === null ? 'omit' : 'include',
      cache: 'no-store',
      redirect: 'error',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000),
      headers: body
        ? { 'Content-Type': 'application/json', Accept: 'application/json' }
        : { Accept: 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
  );
  if (response.status === 401) endSession(generation);
  if (!response.ok) throw new InteractionError(response.status);
  if (generation !== sessionGeneration()) throw new InteractionError(409);
  const value = await response.json();
  if (signal?.aborted || generation !== sessionGeneration())
    throw new InteractionError(409);
  return value;
}
export async function getNoteResponses(
  noteId: number,
  offset = 0,
  signal?: AbortSignal,
): Promise<NoteResponsePage> {
  return page.parse(
    await request(
      `comments/${noteId}/note?offset=${offset}&limit=10`,
      undefined,
      signal,
    ),
  ) as NoteResponsePage;
}
export async function getNoteReactions(noteId: number, signal?: AbortSignal) {
  return z
    .array(reactionSchema)
    .parse(await request(`reactions/${noteId}/note`, undefined, signal));
}
export async function addNoteResponse(
  parentId: number,
  parentEntity: 'note' | 'comment',
  comment: string,
) {
  await request(`comments/${parentId}/${parentEntity}/add`, { comment });
}
/** The server only accepts removal through the response's own stored parent. */
export async function removeNoteResponse({
  id,
  parentId,
  parentEntity,
}: Pick<NoteResponse, 'id' | 'parentId' | 'parentEntity'>) {
  await request(`comments/${parentId}/${parentEntity}/remove`, { id });
}
export async function setNoteReaction(
  parentId: number,
  parentEntity: 'note' | 'comment',
  type: NoteReactionKind,
  pressed: boolean,
) {
  await request(`reactions/${pressed ? 'add' : 'remove'}`, {
    parentId,
    parentEntity,
    type,
  });
}
