import { z } from 'zod';
import type { RationaleScope } from '@/lib/votingCenterRationale.types';
import axiosInstance from '../axiosInstance';
import { aiRole } from './aiAssist';

export const PROPOSAL_QUESTION_LIMIT = 800;
export const PROPOSAL_HISTORY_LIMIT = 6;
export type ProposalChatTurn = { question: string; answer: string };
const reply = z.object({ answer: z.string().trim().min(1).max(4000) });

export async function askProposal(
  scope: RationaleScope,
  input: {
    locale: string;
    model?: string;
    question: string;
    history: ProposalChatTurn[];
  },
  signal: AbortSignal,
) {
  const { data } = await axiosInstance.post(
    `/voting-center/actions/${encodeURIComponent(scope.actionRef)}/rationale/chat`,
    {
      ...input,
      provider: 'openrouter',
      role: aiRole(scope),
      credential: scope.credential,
    },
    { signal, timeout: 120_000 },
  );
  return reply.parse(data);
}
