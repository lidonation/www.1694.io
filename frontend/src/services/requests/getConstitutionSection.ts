import { z } from 'zod';
import axiosInstance from '../axiosInstance';
import {
  constitutionTextFields,
  type ConstitutionDocument,
} from './getConstitutionText';

const response = z
  .object({ id: z.string() })
  .extend(constitutionTextFields.shape);

/**
 * The cited sections of one Constitution version, read from the browser. `from` and
 * `to` are section slugs (the reader's anchors); `to` widens a "2.1 through 2.5" cite.
 * Each part keeps its title so a section reads with its article heading.
 */
export async function getConstitutionSection(
  versionId: string,
  from: string,
  to: string | undefined,
  signal: AbortSignal,
): Promise<ConstitutionDocument> {
  const { data } = await axiosInstance.get(
    `/constitution/versions/${encodeURIComponent(versionId)}`,
    { signal, timeout: 5000 },
  );
  const version = response.parse(data);
  if (version.id !== versionId || !version.text)
    throw new Error('Constitution text unavailable');
  for (const part of version.text.parts) {
    const start = part.sections.findIndex(({ slug }) => slug === from);
    if (start < 0) continue;
    const end = to ? part.sections.findIndex(({ slug }) => slug === to) : start;
    return {
      title: null,
      parts: [
        {
          ...part,
          sections: part.sections.slice(start, Math.max(start, end) + 1),
        },
      ],
    };
  }
  throw new Error('Constitution section not found');
}
