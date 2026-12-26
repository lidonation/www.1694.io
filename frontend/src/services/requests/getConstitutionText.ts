import { z } from 'zod';
import {
  constitutionVersionSchema,
  type ConstitutionVersion,
} from '@/lib/constitutionHistory';
import { getPublicJson } from './getPublicJson';

export const constitutionBlockSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('heading'),
    level: z.number().int().positive(),
    text: z.string(),
  }),
  z.object({ type: z.literal('paragraph'), text: z.string() }),
  z.object({
    type: z.literal('item'),
    marker: z.string(),
    depth: z.number().int().positive(),
    text: z.string(),
  }),
  z.object({
    type: z.literal('row'),
    header: z.boolean(),
    cells: z.array(z.string()),
  }),
]);
const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const documentSchema = z.object({
  title: z.string().nullable(),
  parts: z.array(
    z.object({
      slug,
      label: z.string(),
      title: z.string().nullable(),
      sections: z.array(
        z.object({
          slug,
          title: z.string().nullable(),
          blocks: z.array(constitutionBlockSchema),
        }),
      ),
    }),
  ),
});
export const constitutionTextFields = z.object({
  textCheck: z.enum(['match', 'mismatch', 'unreachable']),
  textSource: z.string().nullable(),
  text: documentSchema.nullable(),
});
const response = constitutionVersionSchema.extend(constitutionTextFields.shape);
export type ConstitutionDocument = z.infer<typeof documentSchema>;
export type ConstitutionBlock = z.infer<typeof constitutionBlockSchema>;
export type ConstitutionTextResult = z.infer<typeof constitutionTextFields>;

export async function getConstitutionText(
  version: ConstitutionVersion,
): Promise<ConstitutionTextResult | undefined> {
  if (!version.anchor || !/^[a-z0-9][a-z0-9._-]*$/i.test(version.id))
    return undefined;
  const data = await getPublicJson<z.infer<typeof response>>(
    `constitution/versions/${version.id}`,
    response,
  );
  if (data?.id !== version.id || data.anchor?.hash !== version.anchor.hash)
    return undefined;
  return {
    textCheck: data.textCheck,
    textSource: data.textSource,
    text: data.textCheck === 'unreachable' ? null : data.text,
  };
}
