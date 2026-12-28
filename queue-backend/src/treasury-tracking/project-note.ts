import { z } from 'zod';
import { noteText } from './transaction-note';

/** Mainnet projects that only tested the contracts (#866). */
const TEST_PROJECTS = new Set(['EX-000-01', 'EX-000-02', '12345']);

const milestones = z
  .array(
    z
      .object({ identifier: noteText, id: noteText })
      .transform(({ identifier, id }) => identifier ?? id)
      .catch(null),
  )
  .catch([]);

const projectNote = z.object({
  instance: z.string(),
  body: z.object({
    event: z.enum(['fund', 'modify']),
    identifier: noteText,
    label: noteText,
    vendor: z.object({ label: noteText }).catch({ label: null }),
    milestones,
  }),
});

export interface ProjectNote {
  projectId: string | null;
  title: string | null;
  vendorName: string | null;
  isTest: boolean;
  /** One per payout, in datum order. */
  milestoneLabels: (string | null)[];
}

/**
 * The names a `Fund` or `Modify` note gives a project. The chain never checks a
 * note, so nothing here may decide an amount or a state.
 */
export function readProjectNote(
  note: unknown,
  instanceId: string,
): ProjectNote | null {
  const parsed = projectNote.safeParse(note).data;
  if (parsed?.instance !== instanceId) return null;
  const { identifier, label, vendor, milestones: labels } = parsed.body;
  return {
    projectId: identifier,
    title: label,
    // Most notes put the vendor's payment address here, which is not a name.
    vendorName: /^addr/.test(vendor.label ?? '') ? null : vendor.label,
    isTest: TEST_PROJECTS.has(identifier),
    milestoneLabels: labels,
  };
}
