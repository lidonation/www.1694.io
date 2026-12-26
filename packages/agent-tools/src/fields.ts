import { z } from 'zod';

/** Canonical address of the 1694.io page that shows the result. */
export const pageUrlSchema = z.url().describe('The page on 1694.io.');

export const slugId = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** For inputs: the last part of a page address, such as `cardano-foundation`. */
export const slugInput = z.string().trim().max(120).regex(slugId);

/** An ada amount. The field that carries it ends in "Ada". */
export const adaAmountSchema = z
  .string()
  .regex(/^-?\d+(\.\d{1,6})?$/)
  .describe('Ada, as a decimal string.');

/** For response schemas: reads a lovelace amount as an ada decimal string. */
export const lovelaceAsAda = z
  .union([z.string().regex(/^-?\d+$/), z.int()])
  .transform((value) => {
    const lovelace = BigInt(value).toString();
    const digits = lovelace.replace('-', '').padStart(7, '0');
    const fraction = digits.slice(-6).replace(/0+$/, '');
    return `${lovelace.startsWith('-') ? '-' : ''}${digits.slice(0, -6)}${
      fraction && `.${fraction}`
    }`;
  });

/** For response schemas: reads an ada amount, sent as a number or as text. */
export const adaDecimal = z
  .union([
    z.string().regex(/^\d+(\.\d{1,6})?$/),
    z
      .number()
      .min(0)
      .max(1e12)
      .transform((ada) => ada.toFixed(6)),
  ])
  .transform((ada) => (ada.includes('.') ? ada.replace(/\.?0+$/, '') : ada));

const optionalText = z.string().nullable().default(null);

/**
 * Response fields `drepName` needs. A directory row says that a name is
 * unverified in `metadataStatus`, a profile in `unverified_name`.
 */
export const drepNameSource = {
  given_name: optionalText,
  unverified_name: optionalText,
  metadataStatus: optionalText,
};

/** Output fields for a DRep's name; fill them with `drepName`. */
export const drepNameShape = {
  name: z.string().nullable().describe('Null when the DRep has no known name.'),
  verified: z
    .boolean()
    .optional()
    .describe('False when the name does not match the on-chain metadata.'),
};

/** The name of a DRep, under the unverified DRep names policy. */
export function drepName(
  row: Record<keyof typeof drepNameSource, string | null>,
): {
  name: string | null;
  verified?: boolean;
} {
  const given = row.given_name?.trim();
  if (given)
    return { name: given, verified: row.metadataStatus !== 'unverified' };
  const unverified = row.unverified_name?.trim();
  return unverified ? { name: unverified, verified: false } : { name: null };
}

/** Output fields for text that may be cut; fill them with `cutText`. */
export const cutTextSchema = z.object({
  text: z.string(),
  cut: z.boolean().describe('True when the page has more of this text.'),
});

/** Characters a text takes in a result, where quotes and controls are escaped. */
export const writtenLength = (text: string) => JSON.stringify(text).length - 2;

/**
 * Shortens text to take at most `limit` characters of the result and says
 * whether it did.
 */
export function cutText(
  text: string,
  limit: number,
): z.output<typeof cutTextSchema> {
  if (writtenLength(text) <= limit) return { text, cut: false };
  if (limit < 1) return { text: '', cut: true };
  let kept = text.slice(0, limit - 1);
  // One character takes at most six when it is escaped.
  for (let over; (over = writtenLength(kept) - limit + 1) > 0;)
    kept = kept.slice(0, -Math.ceil(over / 6));
  // Drops half of a character pair, such as an emoji.
  kept = kept.replace(/[\uD800-\uDBFF]$/, '').trimEnd();
  return { text: `${kept}…`, cut: true };
}

/** Text without line breaks, which cost room and mean nothing in a result. */
export const inOneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** A name or title on one line, cut to `limit`. */
export const oneLine = (text: string, limit: number) =>
  cutText(inOneLine(text), limit).text;
