import { z } from 'zod';
import type { RationaleScope } from './votingCenterRationale.types';

export const PROPOSAL_CHAT_STORED_TURNS = 50;
export const PROPOSAL_CHAT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type StoredProposalChatTurn = { question: string; answer: string };

const chatSchema = z.object({
  savedAt: z.number().finite(),
  turns: z.array(z.object({ question: z.string(), answer: z.string() })),
});

const chatKey = ({ network, credential, actionRef, role }: RationaleScope) =>
  `1694.votingCenter.proposalChat.v1:${network}:${role ?? 'drep'}:${credential}:${actionRef}`;

export function readProposalChat(
  scope: RationaleScope,
  now = Date.now(),
): StoredProposalChatTurn[] {
  const key = chatKey(scope);
  try {
    const parsed = chatSchema.safeParse(
      JSON.parse(window.localStorage.getItem(key) ?? 'null'),
    );
    if (!parsed.success || now - parsed.data.savedAt > PROPOSAL_CHAT_TTL_MS) {
      window.localStorage.removeItem(key);
      return [];
    }
    return parsed.data.turns.slice(-PROPOSAL_CHAT_STORED_TURNS);
  } catch {
    try {
      window.localStorage.removeItem(key);
    } catch {}
    return [];
  }
}

export function saveProposalChat(
  scope: RationaleScope,
  turns: StoredProposalChatTurn[],
  now = Date.now(),
): boolean {
  try {
    const key = chatKey(scope);
    if (!turns.length) window.localStorage.removeItem(key);
    else
      window.localStorage.setItem(
        key,
        JSON.stringify({
          savedAt: now,
          turns: turns.slice(-PROPOSAL_CHAT_STORED_TURNS),
        }),
      );
    return true;
  } catch {
    return false;
  }
}

export const clearProposalChat = (scope: RationaleScope) =>
  saveProposalChat(scope, []);
