import { describe, expect, it } from 'vitest';
import { rateLimited } from './shared/rate-limited';

const json = (body: unknown, status: number, headers?: HeadersInit) =>
  new Response(JSON.stringify(body), { status, headers });

describe('rateLimited', () => {
  it('reads Telegram parameters.retry_after', async () => {
    expect(
      await rateLimited(
        json({ ok: false, parameters: { retry_after: 7 } }, 429),
      ),
    ).toEqual({ retryAfterMs: 7000 });
  });

  it('reads Discord fractional retry_after', async () => {
    expect(
      await rateLimited(json({ retry_after: 0.25, global: false }, 429)),
    ).toEqual({ retryAfterMs: 250 });
  });

  it('falls back to the Retry-After header, then a default', async () => {
    expect(
      await rateLimited(
        new Response('nope', { status: 429, headers: { 'Retry-After': '3' } }),
      ),
    ).toEqual({ retryAfterMs: 3000 });
    expect(await rateLimited(new Response('', { status: 429 }))).toEqual({
      retryAfterMs: 5000,
    });
  });

  it('caps the delay and ignores other statuses', async () => {
    expect(await rateLimited(json({ retry_after: 1e9 }, 429))).toEqual({
      retryAfterMs: 3_600_000,
    });
    expect(await rateLimited(json({ retry_after: 3 }, 500))).toBeNull();
  });

  it('leaves the body readable for the caller', async () => {
    const response = json({ ok: false, parameters: { retry_after: 1 } }, 429);
    await rateLimited(response);
    expect(await response.json()).toMatchObject({ ok: false });
  });
});
