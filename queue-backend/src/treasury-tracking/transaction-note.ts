import { z } from 'zod';

/** The metadata label the treasury contracts publish their notes under. */
export const NOTE_LABEL = '1694';
const MAX_TEXT = 200;

export const transactionNotes = z.array(
  z.object({ label: z.string(), json_metadata: z.unknown() }),
);

/** Published text: over 64 bytes it is split into a list. Null when there is none, or it is not text. */
export const noteText = z
  .union([z.string(), z.array(z.string())])
  .transform(
    (value) =>
      [
        ...[value]
          .flat()
          .join('')
          .replace(/[\p{Cc}\p{Cs}]+/gu, ' ')
          .trim(),
      ]
        .slice(0, MAX_TEXT)
        .join('')
        .trim() || null,
  )
  .nullable()
  .catch(null);
