import { beforeEach, expect, test } from 'vitest';
import {
  clearProposalChat,
  PROPOSAL_CHAT_STORED_TURNS,
  PROPOSAL_CHAT_TTL_MS,
  readProposalChat,
  saveProposalChat,
} from './votingCenterProposalChat';

const drep = { network: 0, credential: 'drep1', actionRef: 'gov_action1' };
const turn = (n: number) => ({ question: `q${n}`, answer: `a${n}` });

beforeEach(() => window.localStorage.clear());

test('restores each proposal chat separately', () => {
  saveProposalChat(drep, [turn(1)]);
  saveProposalChat({ ...drep, actionRef: 'gov_action2' }, [turn(2)]);
  expect(readProposalChat(drep)).toEqual([turn(1)]);
  expect(readProposalChat({ ...drep, actionRef: 'gov_action2' })).toEqual([
    turn(2),
  ]);
});

test('isolates credentials, roles and networks', () => {
  saveProposalChat(drep, [turn(1)]);
  expect(readProposalChat({ ...drep, credential: 'drep2' })).toEqual([]);
  expect(readProposalChat({ ...drep, role: 'committee' })).toEqual([]);
  expect(readProposalChat({ ...drep, network: 1 })).toEqual([]);
});

test('clears a chat', () => {
  saveProposalChat(drep, [turn(1)]);
  clearProposalChat(drep);
  expect(readProposalChat(drep)).toEqual([]);
  expect(window.localStorage.length).toBe(0);
});

test('caps stored turns', () => {
  const many = Array.from({ length: 60 }, (_, n) => turn(n));
  saveProposalChat(drep, many);
  const restored = readProposalChat(drep);
  expect(restored).toHaveLength(PROPOSAL_CHAT_STORED_TURNS);
  expect(restored.at(-1)).toEqual(turn(59));
});

test('expires old chats', () => {
  saveProposalChat(drep, [turn(1)], 0);
  expect(readProposalChat(drep, PROPOSAL_CHAT_TTL_MS)).toEqual([turn(1)]);
  expect(readProposalChat(drep, PROPOSAL_CHAT_TTL_MS + 1)).toEqual([]);
  expect(window.localStorage.length).toBe(0);
});

test('drops corrupt or foreign data', () => {
  saveProposalChat(drep, [turn(1)]);
  const key = window.localStorage.key(0)!;
  window.localStorage.setItem(key, '{not json');
  expect(readProposalChat(drep)).toEqual([]);
  window.localStorage.setItem(key, JSON.stringify({ turns: [{ q: 1 }] }));
  expect(readProposalChat(drep)).toEqual([]);
  expect(window.localStorage.getItem(key)).toBeNull();
});
