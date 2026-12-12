import { describe, it, expect } from 'vitest';
import { sealGovtool, openGovtool } from './govtool-session.crypto';

describe('GovTool encryption', () => {
  const key = Buffer.alloc(32, 7);
  it('encrypts tokens with randomized authenticated session binding', () => {
    const value = { jwt: 'private-access', refreshToken: 'private-refresh' };
    const a = sealGovtool(key, 'session-a', value);
    expect(a).not.toContain('private');
    expect(a).not.toEqual(sealGovtool(key, 'session-a', value));
    expect(openGovtool(key, 'session-a', a)).toEqual(value);
    expect(() => openGovtool(key, 'session-b', a)).toThrow();
    expect(() => openGovtool(Buffer.alloc(32, 8), 'session-a', a)).toThrow();
    expect(() =>
      openGovtool(key, 'session-a', a.slice(0, -4) + 'AAAA'),
    ).toThrow();
  });
});
