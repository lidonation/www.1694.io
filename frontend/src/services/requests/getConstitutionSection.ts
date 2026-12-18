import { z } from 'zod';
import axiosInstance from '../axiosInstance';
import {
  constitutionTextFields,
  type ConstitutionDocument,
} from './getConstitutionText';

const response = z
  .object({ id: z.string() })
  .extend(constitutionTextFields.shape);

export type ConstitutionVersionText = {
  text: ConstitutionDocument;
  /** `mismatch`: the file at the anchor no longer matches the hash recorded on chain. */
  textCheck: 'match' | 'mismatch';
};

/**
 * One Constitution version's text, read from the browser. Text the server could not
 * re-read from its anchor is unavailable, as in the full reader.
 */
export async function getConstitutionVersionText(
  versionId: string,
  signal: AbortSignal,
): Promise<ConstitutionVersionText> {
  const { data } = await axiosInstance.get(
    `/constitution/versions/${encodeURIComponent(versionId)}`,
    { signal, timeout: 5000 },
  );
  const version = response.parse(data);
  if (
    version.id !== versionId ||
    !version.text ||
    version.textCheck === 'unreachable'
  )
    throw new Error('Constitution text unavailable');
  return { text: version.text, textCheck: version.textCheck };
}

/**
 * The cited sections of a Constitution text. `from` and `to` are section slugs (the
 * reader's anchors); `to` widens a "2.1 through 2.5" cite. Each part keeps its title so
 * a section reads with its article heading. Null when the text has no such section.
 */
export function constitutionSection(
  text: ConstitutionDocument,
  from: string,
  to?: string,
): ConstitutionDocument | null {
  for (const part of text.parts) {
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
  return null;
}
