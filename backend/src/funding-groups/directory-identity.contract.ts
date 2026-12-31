import { z } from 'zod';

const text = z.string().trim().min(1);
const slug = text.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const url = z
  .url()
  .refine(
    (value) => ['https:', 'http:'].includes(new URL(value).protocol),
    'Expected an HTTP(S) address',
  );
export const directorySourceSchema = z.object({
  url,
  readAt: z.iso.date(),
  note: text,
});
export const fundingRoleSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('confirmed'),
    evidence: z.array(directorySourceSchema).min(1),
  }),
  z.object({
    status: z.literal('none'),
    evidence: z.array(directorySourceSchema).min(1),
  }),
  z.object({ status: z.literal('unresolved'), reason: text }),
]);
export const directoryIdentityShape = {
  /** Null for a historical record, which is no organisation. */
  officialUrl: url.nullable(),
  identitySource: directorySourceSchema,
  aliases: z.array(text),
  fundingRoles: z.object({
    recipient: fundingRoleSchema,
    administrator: fundingRoleSchema,
  }),
  relationships: z.array(
    z.object({
      type: z.enum(['project-of', 'related-project']),
      groupSlug: slug,
      url,
      source: directorySourceSchema,
    }),
  ),
  fundingModelReason: text.nullable(),
};

const attributionFact = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('known'),
    id: text,
    source: directorySourceSchema,
  }),
  z.object({ status: z.literal('unresolved'), reason: text }),
]);
// These dimensions describe a canonical award, not the directory identity's roles.
export const awardAttributionSchema = z.object({
  origin: attributionFact,
  approvalProcess: attributionFact,
  administrator: z.union([
    attributionFact,
    z.object({
      status: z.literal('not-applicable'),
      reason: text,
      source: directorySourceSchema,
    }),
  ]),
  recipient: attributionFact,
});
