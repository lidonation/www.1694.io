import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  receiveSignal,
  sendSignal,
  signalChatUrl,
  signalCodeIn,
  signalConfig,
  signalLinkCode,
} from './shared/signal';

const complete = {
  NOTIFICATION_SIGNAL_RPC_URL: 'http://drep-signal-cli:8080',
  NOTIFICATION_SIGNAL_NUMBER: '+15550001694',
};
const signal = signalConfig(new ConfigService(complete));
const aci = '0f8a1c2e-3b4d-4e5f-8a9b-0c1d2e3f4a5b';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const rpc = (body: unknown, status = 200) => {
  const fetch = vi.fn(() => Promise.resolve(json(body, status)));
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

afterEach(() => vi.unstubAllGlobals());

describe('signalConfig', () => {
  it('needs an E.164 number and a plain http(s) daemon URL', () => {
    expect(signal).toEqual({
      rpcUrl: 'http://drep-signal-cli:8080/api/v1/rpc',
      number: '+15550001694',
    });
    for (const key of Object.keys(complete))
      expect(
        signalConfig(new ConfigService({ ...complete, [key]: '' })),
      ).toBeNull();
    for (const override of [
      { NOTIFICATION_SIGNAL_NUMBER: '15550001694' },
      { NOTIFICATION_SIGNAL_NUMBER: '+0555' },
      { NOTIFICATION_SIGNAL_RPC_URL: 'ftp://drep-signal-cli:8080' },
      { NOTIFICATION_SIGNAL_RPC_URL: 'http://user:pw@drep-signal-cli:8080' },
      { NOTIFICATION_SIGNAL_RPC_URL: 'http://drep-signal-cli:8080/?x=1' },
      { NOTIFICATION_SIGNAL_RPC_URL: 'not a url' },
    ])
      expect(
        signalConfig(new ConfigService({ ...complete, ...override })),
      ).toBeNull();
  });

  it('opens a chat with the 1694 number on signal.me', () => {
    expect(signalChatUrl(signal.number)).toBe(
      'https://signal.me/#p/+15550001694',
    );
  });
});

describe('Signal link codes', () => {
  it('issues readable codes that survive the ways people retype them', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const code = signalLinkCode();
      expect(code).toMatch(
        /^(?:[0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/,
      );
      seen.add(code);
      expect(signalCodeIn(code)).toBe(code);
      expect(signalCodeIn(` ${code.toLowerCase()} `)).toBe(code);
      expect(signalCodeIn(code.replaceAll('-', ''))).toBe(code);
      expect(signalCodeIn(code.replaceAll('-', ' '))).toBe(code);
    }
    expect(seen.size).toBe(500);
  });

  it('reads only a message that is exactly one code', () => {
    for (const text of [
      '',
      'hello',
      'ABCD-EFGH',
      'ABCD-EFGH-JKMN-PQR',
      'ABCD-EFGH-JKMN-PQRST',
      'ABCD-EFGH-JKMN-PQRI',
      'my code is ABCD-EFGH-JKMN-PQRS',
      'ABCD-EFGH-JKMN-PQRS please',
    ])
      expect(signalCodeIn(text)).toBeNull();
  });
});

describe('sendSignal', () => {
  it('posts one JSON-RPC send to the verified account and needs a success result', async () => {
    const fetch = rpc({
      jsonrpc: '2.0',
      id: 1,
      result: { timestamp: 1, results: [{ type: 'SUCCESS' }] },
    });
    expect(await sendSignal(signal, aci, 'Hello')).toBe(true);
    const [url, init] = fetch.mock.calls[0] as unknown as [
      string,
      { body: string },
    ];
    expect(String(url)).toBe(signal.rpcUrl);
    expect(JSON.parse(init.body)).toMatchObject({
      jsonrpc: '2.0',
      method: 'send',
      params: { recipient: [aci], message: 'Hello' },
    });
  });

  it('reports a refused send as failed', async () => {
    rpc({
      jsonrpc: '2.0',
      id: 1,
      result: { results: [{ type: 'UNREGISTERED_FAILURE' }] },
    });
    expect(await sendSignal(signal, aci, 'Hello')).toBe(false);
    rpc({ jsonrpc: '2.0', id: 1, error: { code: -1, message: 'Failed' } });
    expect(await sendSignal(signal, aci, 'Hello')).toBe(false);
  });

  it('rejects when the daemon, or Signal behind it, is out of reach', async () => {
    for (const [body, status] of [
      [{ unexpected: true }, 500],
      [{ jsonrpc: '2.0', id: 1, error: { code: -3, message: 'IO' } }, 200],
      [{ id: 1, result: { results: [{ type: 'NETWORK_FAILURE' }] } }, 200],
    ] as const) {
      rpc(body, status);
      await expect(sendSignal(signal, aci, 'Hello')).rejects.toThrow(
        'unavailable',
      );
    }
  });

  it('turns Signal rate limiting into a pause with its retry delay', async () => {
    rpc({
      jsonrpc: '2.0',
      id: 1,
      error: {
        code: -5,
        message: 'Failed to send message due to rate limiting',
        data: {
          response: {
            results: [{ type: 'RATE_LIMIT_FAILURE', retryAfterSeconds: 90 }],
          },
        },
      },
    });
    expect(await sendSignal(signal, aci, 'Hello')).toEqual({
      retryAfterMs: 90_000,
    });
    rpc({ jsonrpc: '2.0', id: 1, error: { code: -5, message: 'limited' } });
    expect(await sendSignal(signal, aci, 'Hello')).toEqual({
      retryAfterMs: 60_000,
    });
    rpc({}, 429);
    expect(await sendSignal(signal, aci, 'Hello')).toEqual({
      retryAfterMs: 5000,
    });
  });
});

describe('receiveSignal', () => {
  it('returns direct text messages by sender account and drops the rest', async () => {
    const fetch = rpc({
      jsonrpc: '2.0',
      id: 1,
      result: [
        {
          envelope: {
            sourceUuid: aci.toUpperCase(),
            dataMessage: { message: 'ABCD-EFGH' },
          },
        },
        {
          envelope: {
            sourceUuid: aci,
            dataMessage: { message: 'ABCD-EFGH', groupInfo: { groupId: 'x' } },
          },
        },
        { envelope: { sourceUuid: aci, receiptMessage: { when: 1 } } },
        { envelope: { sourceUuid: aci, dataMessage: { message: null } } },
        {
          envelope: {
            sourceUuid: 'not-an-account',
            dataMessage: { message: 'x' },
          },
        },
        'garbage',
      ],
    });
    expect(await receiveSignal(signal)).toEqual([
      { from: aci, text: 'ABCD-EFGH' },
    ]);
    const [, init] = fetch.mock.calls[0] as unknown as [
      string,
      { body: string },
    ];
    expect(JSON.parse(init.body)).toMatchObject({
      method: 'receive',
    });
  });

  it('rejects when the daemon did not hand over its inbox', async () => {
    rpc({ jsonrpc: '2.0', id: 1, error: { code: -3, message: 'IO' } });
    await expect(receiveSignal(signal)).rejects.toThrow();
    rpc({}, 503);
    await expect(receiveSignal(signal)).rejects.toThrow();
  });
});
