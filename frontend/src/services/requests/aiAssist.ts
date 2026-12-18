import { z } from 'zod';
import axiosInstance from '../axiosInstance';
import type { RationaleScope } from '@/lib/votingCenterRationale.types';

export const aiProviders = ['openrouter'] as const;
export type AiProviderId = (typeof aiProviders)[number];
export type AiRole = 'drep' | 'committee';

const connection = z.object({
  provider: z.enum(aiProviders),
  keyHash: z.string().regex(/^[a-f0-9]{64}$/),
  connectedAt: z.string(),
});
export type AiConnection = z.infer<typeof connection>;

const connections = z.object({
  available: z.boolean(),
  providers: z.array(
    z.object({ id: z.enum(aiProviders), connection: connection.nullable() }),
  ),
});
export type AiConnections = z.infer<typeof connections>;

const modelCatalog = z.object({
  defaultModel: z.string(),
  models: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type AiModelCatalog = z.infer<typeof modelCatalog>;

export async function getAiModels(
  role: AiRole,
  credential: string,
  signal?: AbortSignal,
) {
  const { data } = await axiosInstance.get(
    '/voting-center/ai/openrouter/models',
    {
      params: { role, credential },
      signal,
    },
  );
  return modelCatalog.parse(data);
}

const assist = z.object({
  summary: z.string(),
  checklist: z.record(
    z.string(),
    z.object({
      mark: z.enum(['yes', 'no', 'unsure']),
      comment: z.string(),
    }),
  ),
});
export type RationaleAssist = z.infer<typeof assist>;

export type RationaleAssistItem = {
  id: string;
  question: string;
  sections: string[];
};

export const aiRole = (scope: Pick<RationaleScope, 'role'>): AiRole =>
  scope.role ?? 'drep';

export async function getAiConnections(
  role: AiRole,
  credential: string,
  signal?: AbortSignal,
) {
  const { data } = await axiosInstance.get('/voting-center/ai/connections', {
    params: { role, credential },
    signal,
  });
  return connections.parse(data);
}

export async function authorizeAiProvider(
  provider: AiProviderId,
  input: {
    role: AiRole;
    credential: string;
    callbackUrl: string;
    codeChallenge: string;
    state: string;
  },
) {
  const { data } = await axiosInstance.post(
    `/voting-center/ai/${provider}/authorize`,
    input,
  );
  return z.object({ url: z.string().url() }).parse(data).url;
}

export async function connectAiProvider(
  provider: AiProviderId,
  input: {
    role: AiRole;
    credential: string;
    code: string;
    codeVerifier: string;
  },
) {
  const { data } = await axiosInstance.post(
    `/voting-center/ai/${provider}/connect`,
    input,
  );
  return connection.parse(data);
}

export async function disconnectAiProvider(
  provider: AiProviderId,
  role: AiRole,
  credential: string,
) {
  await axiosInstance.delete(`/voting-center/ai/${provider}/connection`, {
    params: { role, credential },
  });
}

export async function requestRationaleAssist(
  scope: RationaleScope,
  input: {
    provider: AiProviderId;
    model?: string;
    locale: string;
    constitutionHash: string;
    items: RationaleAssistItem[];
  },
  signal?: AbortSignal,
) {
  const { data } = await axiosInstance.post(
    `/voting-center/actions/${encodeURIComponent(scope.actionRef)}/rationale/assist`,
    { ...input, role: aiRole(scope), credential: scope.credential },
    { signal, timeout: 120_000 },
  );
  return assist.parse(data);
}
