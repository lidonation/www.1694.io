import { expect, test, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { AiProviderError } from '../ai/ai-provider';
import {
  aiAuthorization,
  aiConnect,
  proposalChatRequest,
  rationaleAssistRequest,
} from './rationale-assist.contract';
import { RationaleAssistController } from './rationale-assist.controller';

const action = `${'a'.repeat(64)}#3`;
const credential = 'drep1test';
const req = {} as Request;
const assistInput = rationaleAssistRequest.parse({
  credential,
  provider: 'openrouter',
  locale: 'en',
  constitutionHash: 'b'.repeat(64),
  items: [{ id: 'common.anchor', question: 'Anchored?', sections: [] }],
});

function setup({ enabled = true } = {}) {
  const require = vi.fn().mockResolvedValue({ credential });
  const provider = {
    authorizationUrl: vi.fn().mockReturnValue('https://openrouter.ai/auth?x'),
    exchangeCode: vi.fn().mockResolvedValue('sk-or-user'),
  };
  const connections = {
    enabled,
    list: vi.fn().mockResolvedValue([]),
    save: vi.fn().mockResolvedValue({ provider: 'openrouter' }),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  const assist = vi.fn().mockResolvedValue({ summary: 's', checklist: {} });
  const chat = vi.fn().mockResolvedValue({ answer: 'Proposal answer' });
  const review = vi.fn().mockResolvedValue({});
  const eligibility = vi.fn().mockResolvedValue({ eligible: true });
  const controller = new RationaleAssistController(
    { require } as never,
    { ids: () => ['openrouter'], get: () => provider } as never,
    connections as never,
    { assist, chat } as never,
    { review } as never,
    { eligibility } as never,
    new ConfigService({
      AUTH_ALLOWED_ORIGINS: 'https://www.1694.io, http://localhost:3000',
    }),
  );
  return {
    controller,
    require,
    provider,
    connections,
    assist,
    chat,
    review,
    eligibility,
  };
}

test('lists providers for the signed-in role, and reports the feature off without a sealing key', async () => {
  const { controller, require, connections } = setup();
  connections.list.mockResolvedValueOnce([
    { provider: 'openrouter', keyHash: 'h', connectedAt: 't' },
  ]);
  await expect(
    controller.list({ credential, role: 'committee' }, req),
  ).resolves.toEqual({
    available: true,
    providers: [
      {
        id: 'openrouter',
        connection: { provider: 'openrouter', keyHash: 'h', connectedAt: 't' },
      },
    ],
  });
  expect(require).toHaveBeenCalledWith(req, 'committee');
  expect(connections.list).toHaveBeenCalledWith({
    role: 'committee',
    credential,
  });
  const off = setup({ enabled: false });
  await expect(
    off.controller.list({ credential, role: 'drep' }, req),
  ).resolves.toEqual({
    available: false,
    providers: [],
  });
});

test('only sends the approval code back to one of this site’s own origins', async () => {
  const { controller, provider } = setup();
  const input = aiAuthorization.parse({
    credential,
    callbackUrl: 'https://www.1694.io/en/voting-center/connect/openrouter',
    codeChallenge: 'c'.repeat(43),
    state: 's'.repeat(32),
  });
  await expect(controller.authorize('openrouter', input, req)).resolves.toEqual(
    {
      url: 'https://openrouter.ai/auth?x',
    },
  );
  expect(provider.authorizationUrl).toHaveBeenCalledWith(input);
  await expect(
    controller.authorize(
      'openrouter',
      { ...input, callbackUrl: 'https://evil.example/steal' },
      req,
    ),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    controller.authorize(
      'openrouter',
      { ...input, callbackUrl: `blob:${input.callbackUrl}` },
      req,
    ),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    setup({ enabled: false }).controller.authorize('openrouter', input, req),
  ).rejects.toMatchObject({ status: 503 });
  expect(provider.authorizationUrl).toHaveBeenCalledTimes(1);
});

test('stores the exchanged key for the signed-in owner and reports a rejected code', async () => {
  const { controller, provider, connections } = setup();
  const input = aiConnect.parse({
    credential,
    code: 'code',
    codeVerifier: 'v'.repeat(43),
  });
  await controller.connect('openrouter', input, req);
  expect(provider.exchangeCode).toHaveBeenCalledWith(input);
  expect(connections.save).toHaveBeenCalledWith(
    { role: 'drep', credential },
    'openrouter',
    'sk-or-user',
  );
  provider.exchangeCode.mockRejectedValueOnce(
    new AiProviderError('unauthorized'),
  );
  await expect(
    controller.connect('openrouter', input, req),
  ).rejects.toMatchObject({
    status: 400,
    response: { code: 'ai_code_rejected' },
  });
  const off = setup({ enabled: false });
  await expect(
    off.controller.connect('openrouter', input, req),
  ).rejects.toMatchObject({ status: 503 });
  expect(off.provider.exchangeCode).not.toHaveBeenCalled();
});

test('rejects a wallet switch before exchange or disconnect', async () => {
  const { controller, provider, connections } = setup();
  const other = { role: 'drep' as const, credential: 'other' };
  await expect(
    controller.connect(
      'openrouter',
      aiConnect.parse({ ...other, code: 'c', codeVerifier: 'v'.repeat(43) }),
      req,
    ),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    controller.disconnect('openrouter', other, req),
  ).rejects.toMatchObject({ status: 403 });
  expect(provider.exchangeCode).not.toHaveBeenCalled();
  expect(connections.remove).not.toHaveBeenCalled();
});

test('refuses unsigned sessions before touching any key', async () => {
  const { controller, require, connections, provider, assist } = setup();
  require.mockRejectedValue({ status: 401 });
  await expect(
    controller.list({ credential, role: 'drep' }, req),
  ).rejects.toMatchObject({
    status: 401,
  });
  await expect(
    controller.connect(
      'openrouter',
      aiConnect.parse({ credential, code: 'c', codeVerifier: 'v'.repeat(43) }),
      req,
    ),
  ).rejects.toMatchObject({ status: 401 });
  await expect(
    controller.disconnect('openrouter', { credential, role: 'drep' }, req),
  ).rejects.toMatchObject({ status: 401 });
  await expect(
    controller.assist(action, assistInput, req),
  ).rejects.toMatchObject({ status: 401 });
  expect(connections.list).not.toHaveBeenCalled();
  expect(connections.remove).not.toHaveBeenCalled();
  expect(provider.exchangeCode).not.toHaveBeenCalled();
  expect(assist).not.toHaveBeenCalled();
});

test('drafts only for the signed-in voter while the action is open to their role', async () => {
  const { controller, assist, review, eligibility } = setup();
  await controller.assist(action, assistInput, req);
  expect(review).toHaveBeenCalledWith(credential, action);
  expect(assist).toHaveBeenCalledWith(
    { role: 'drep', credential },
    action,
    assistInput,
  );
  await expect(
    controller.assist(action, { ...assistInput, credential: 'switched' }, req),
  ).rejects.toMatchObject({ status: 403 });
  review.mockRejectedValueOnce({ status: 404 });
  await expect(
    controller.assist(action, assistInput, req),
  ).rejects.toMatchObject({ status: 404 });

  const committee = { ...assistInput, role: 'committee' as const };
  await controller.assist(action, committee, req);
  expect(eligibility).toHaveBeenCalledWith(req, action);
  eligibility.mockResolvedValueOnce({ eligible: false });
  await expect(controller.assist(action, committee, req)).rejects.toMatchObject(
    { status: 404 },
  );
  expect(assist).toHaveBeenCalledTimes(2);
});

test('chat uses the same eligibility gate and rejects a switched credential', async () => {
  const { controller, chat, eligibility, review } = setup();
  const input = proposalChatRequest.parse({
    credential,
    provider: 'openrouter',
    locale: 'en',
    question: 'What changes?',
    history: [],
  });
  await expect(controller.chat(action, input, req)).resolves.toEqual({
    answer: 'Proposal answer',
  });
  expect(review).toHaveBeenCalledWith(credential, action);
  expect(chat).toHaveBeenCalledWith(
    { role: 'drep', credential },
    action,
    input,
  );
  await expect(
    controller.chat(action, { ...input, credential: 'switched' }, req),
  ).rejects.toMatchObject({ status: 403 });
  eligibility.mockResolvedValueOnce({ eligible: false });
  await expect(
    controller.chat(action, { ...input, role: 'committee' }, req),
  ).rejects.toMatchObject({ status: 404 });
  expect(chat).toHaveBeenCalledTimes(1);
});
