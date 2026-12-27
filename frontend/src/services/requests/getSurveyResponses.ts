import { z } from 'zod';
import { urls } from '@/constants/urls';
import axiosInstance from '../axiosInstance';
import type { SurveyCount } from './getSurveyTally';

const natural = z.number().int().nonnegative();
const position = z.object({
  tx_hash: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable(),
  response_index: natural,
  tx_index: natural,
  slot: natural,
  reason: z.string().nullable().optional(),
  reason_text: z.string().nullable(),
});
export const responseStatuses = [
  'counted',
  'replaced',
  'notCounted',
  'sealed',
  'excludedAtClose',
] as const;
const row = position.extend({
  epoch: natural.nullable(),
  status: z.enum(responseStatuses),
  role: natural.nullable(),
  credential: z
    .object({
      kind: z.union([z.literal(0), z.literal(1)]),
      hash: z.string().regex(/^[0-9a-f]{56}$/),
    })
    .nullable(),
  credential_name: z.string().nullable().optional(),
  rationale: z.object({ url: z.string() }).nullable(),
  answers: z
    .array(z.object({ question: z.number().int(), text: z.string() }))
    .nullable(),
});
const page = z.object({
  data: z.array(row).max(100),
  unreadable: z.array(position).max(100),
  next_cursor: z.string().nullable(),
  reasons: z.array(
    z.object({ reason: z.string(), text: z.string(), count: natural }),
  ),
});
export type ResponseRow = z.infer<typeof row>;

function base(tx: string, index: number) {
  const hash = z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .parse(tx);
  return `/surveys/${hash}/${natural.max(65535).parse(index)}`;
}

/** CC0 1.0, approved by the project owner on 24 December 2026 (#836). */
export const surveyCsvLicence =
  'https://creativecommons.org/publicdomain/zero/1.0/';

export function surveyCsvHref(
  tx: string,
  index: number,
  kind: 'responses' | 'tally',
  count: SurveyCount = 'credential',
) {
  const weighting =
    kind === 'tally' && count !== 'credential' ? `?count=${count}` : '';
  return `${urls.baseServerUrl.replace(/\/$/, '')}${base(tx, index)}/${kind}.csv${weighting}`;
}

export async function getSurveyResponses(
  tx: string,
  index: number,
  params: { after?: string; role?: string; status?: string; reason?: string },
  signal?: AbortSignal,
) {
  const result = await axiosInstance.get<unknown>(
    `${base(tx, index)}/response-records`,
    { params, signal },
  );
  return page.parse(result.data);
}
