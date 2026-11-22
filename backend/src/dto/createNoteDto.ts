import { z } from 'zod';
import { nonBlankString } from '../common/validation/primitives';

export const NOTE_VISIBILITIES = ['everyone', 'delegators', 'myself'] as const;

/**
 * Body of POST /notes/new and POST /notes/:id/update.
 * Unknown keys are stripped: the update handler copies every key onto the
 * stored note, so only these fields may reach it (no `id`, `author`, ...).
 */
export const createNoteSchema = z.object({
  title: nonBlankString,
  tag: z.array(z.string()).nullish(),
  content: z.string().min(1),
  stake_addr: z.string().min(1),
  drep: z.string().min(1),
  visibility: z.enum(NOTE_VISIBILITIES),
});

export type createNoteDto = z.infer<typeof createNoteSchema>;
