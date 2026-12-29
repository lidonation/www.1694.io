import { HttpService } from '@nestjs/axios';
import axios, { type AxiosAdapter } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryHttpCacheStore } from './http-cache';
import { HttpClient } from './http-client';
import { OutboundBusyError, OutboundGate } from './outbound-gate';

const limits = {
  maxConcurrent: 2,
  maxWaiting: 1,
  maxWaitMs: 30,
  timeoutMs: 500,
};

/** Tasks that finish only when told to, with a count of how many run now. */
function controlled() {
  const open: (() => void)[] = [];
  return {
    open,
    task: () => new Promise<string>((done) => open.push(() => done('ok'))),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('OutboundGate', () => {
  it('runs no more than the cap and hands a freed slot to the waiting call', async () => {
    const gate = new OutboundGate({ ...limits, maxWaitMs: 1000 });
    const { open, task } = controlled();
    const calls = [gate.run(task), gate.run(task), gate.run(task)];
    await vi.waitFor(() => expect(open).toHaveLength(2));
    open[0]();
    await vi.waitFor(() => expect(open).toHaveLength(3));
    open.forEach((finish) => finish());
    expect(await Promise.all(calls)).toEqual(['ok', 'ok', 'ok']);
  });

  it('refuses at once when the waiting line is full, and after the longest wait', async () => {
    const gate = new OutboundGate(limits);
    const { open, task } = controlled();
    const running = [gate.run(task), gate.run(task)];
    const waiting = gate.run(task);
    await expect(gate.run(task)).rejects.toBeInstanceOf(OutboundBusyError);
    await expect(waiting).rejects.toMatchObject({ status: 503 });
    expect(open).toHaveLength(2);
    open.forEach((finish) => finish());
    await Promise.all(running);
    const next = gate.run(task);
    await vi.waitFor(() => expect(open).toHaveLength(3));
    open[2]();
    expect(await next).toBe('ok');
  });

  it('frees the slot of a call that failed', async () => {
    const gate = new OutboundGate({ ...limits, maxConcurrent: 1 });
    await expect(
      gate.run(() => Promise.reject(new Error('down'))),
    ).rejects.toThrow('down');
    expect(await gate.run(() => Promise.resolve('ok'))).toBe('ok');
  });
});

describe('HttpClient behind a gate', () => {
  const client = (adapter: AxiosAdapter) => {
    const http = new HttpService(axios.create({ adapter }) as never);
    return new HttpClient(http, new MemoryHttpCacheStore(), {
      enabled: true,
      defaultTtl: 60,
      upstreamTtls: {},
      maxBytes: 1024,
      gate: new OutboundGate({ ...limits, maxConcurrent: 1, maxWaiting: 0 }),
    });
  };

  it('caps axios and fetch calls together, but not answers from the cache', async () => {
    const { open, task } = controlled();
    const timeouts: (number | undefined)[] = [];
    const http = client(async (config) => {
      timeouts.push(config.timeout);
      return {
        data: await task(),
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    });
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);

    const first = http.axios.get('https://gateway.test/a', { timeout: 30_000 });
    await vi.waitFor(() => expect(open).toHaveLength(1));
    await expect(http.axios.get('https://gateway.test/b')).rejects.toThrow(
      OutboundBusyError,
    );
    await expect(http.fetch('https://gateway.test/c')).rejects.toThrow(
      OutboundBusyError,
    );
    expect(fetched).not.toHaveBeenCalled();
    open[0]();
    expect((await first).data).toBe('ok');
    expect(timeouts).toEqual([500]);

    const busy = http.axios.get('https://gateway.test/d');
    await vi.waitFor(() => expect(open).toHaveLength(2));
    expect((await http.axios.get('https://gateway.test/a')).data).toBe('ok');
    open[1]();
    await busy;
  });

  it('holds the slot of a fetch until its body has arrived', async () => {
    let finish = () => {};
    const body = new ReadableStream({
      start(controller) {
        finish = () => {
          controller.enqueue(new TextEncoder().encode('late'));
          controller.close();
        };
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(new Response(body, { status: 200 })),
    );
    const http = client(() => Promise.reject(new Error('unused')));
    const first = http.fetch('https://gateway.test/a');
    await expect(http.fetch('https://gateway.test/b')).rejects.toThrow(
      OutboundBusyError,
    );
    finish();
    expect(await (await first).text()).toBe('late');
  });
});
