import { z } from 'zod';
import { urls } from '@/constants/urls';

export const reportEndpoint = () =>
  `${urls.baseServerUrl.replace(/\/$/, '')}/footer/community-feedback`;
export const reportTotalsKey = ['footer-community-feedback'] as const;

const count = z.int().nonnegative();
const counts = z
  .object({
    total: count,
    open: count,
    closed: count,
    bug: count,
    feature: count,
  })
  .refine(
    (value) =>
      value.open + value.closed === value.total &&
      value.bug + value.feature === value.total,
  );
const totals = z.union([
  z.object({
    state: z.enum(['disabled', 'unavailable']),
    followUpEnabled: z.boolean().optional(),
  }),
  z.object({
    state: z.enum(['available', 'stale']),
    counts,
    observedAt: z.iso.datetime(),
    followUpEnabled: z.boolean().optional(),
  }),
]);
const credentials = z.object({
  token: z.string().min(1),
  siteKey: z.string().min(1),
});
export type ReportCredentials = z.infer<typeof credentials>;
const receipt = z
  .object({
    state: z.literal('confirmed'),
    iid: z.int().positive(),
    // Present only once the team has made the issue public.
    url: z
      .string()
      .regex(
        /^https:\/\/gitlab\.2lovelaces\.io\/[\w.-]+(?:\/[\w.-]+)+\/-\/(?:work_items|issues)\/[1-9]\d*$/,
      )
      .optional(),
  })
  .refine(({ iid, url }) => !url || url.endsWith(`/${iid}`));
export type Receipt = z.infer<typeof receipt>;
const result = z.union([
  receipt,
  z.object({ state: z.enum(['checking', 'retryable', 'missing']) }),
]);
const refusal = z.object({
  code: z.enum([
    'spam',
    'form-expired',
    'too-fast',
    'links',
    'verification',
    'verification-unavailable',
  ]),
});
export type Refusal = z.infer<typeof refusal>['code'];

const fetchOptions = {
  credentials: 'omit',
  cache: 'no-store',
  redirect: 'error',
} as const;

async function read<T>(
  path: string,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(12_000);
  const response = await fetch(`${reportEndpoint()}${path}`, {
    ...fetchOptions,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error('Reports unavailable');
  return schema.parse(await response.json());
}

export const readTotals = (signal: AbortSignal) =>
  read('/metrics', totals, signal);
export const readCredentials = () => read('/form', credentials);

export function send(path: string, data: object) {
  return fetch(`${reportEndpoint()}${path}`, {
    ...fetchOptions,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12_000),
  });
}

export async function post(path: string, data: object) {
  const response = await send(path, data);
  if (response.status === 429) return { state: 'limited' } as const;
  if (response.status === 422 || response.status === 503) {
    const refused = refusal.safeParse(await response.json().catch(() => null));
    // Nothing was saved, so the same draft can be sent again.
    if (refused.success)
      return { state: 'refused', code: refused.data.code } as const;
  }
  if ([400, 409, 422].includes(response.status))
    return { state: 'invalid' } as const;
  if (!response.ok) throw new Error('Report outcome unavailable');
  return result.parse(await response.json());
}
