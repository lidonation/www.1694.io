import { describe, expect, it } from 'vitest';
import { isUploadAddress, isUploadId, uploadPath } from './upload-contract';
describe('shared API-only upload addresses', () => {
  const id = 'cf4df825-a780-4d35-9496-72b6ed274ff0';
  it('accepts only the UUID file route on the configured API origin', () => {
    const path = uploadPath(id);
    expect(isUploadAddress(path, 'https://api.1694.io')).toBe(true);
    expect(
      isUploadAddress(`https://api.1694.io${path}`, 'https://api.1694.io'),
    ).toBe(true);
    for (const address of [
      `https://evil.test${path}`,
      `https://api.1694.io/other/${id}`,
      `${path}?noteId=2`,
      `${path}#x`,
      '/attachments/chart.png',
      `https://api.1694.io@evil.test${path}`,
    ])
      expect(isUploadAddress(address, 'https://api.1694.io')).toBe(false);
    expect(() => uploadPath('chart.png')).toThrow();
  });
  it('recognises only a version 4 UUID as an issued file id', () => {
    expect(isUploadId(id)).toBe(true);
    expect(isUploadId(id.toUpperCase())).toBe(true);
    for (const name of ['chart.png', `${id}.png`, `x${id}`, ''])
      expect(isUploadId(name)).toBe(false);
  });
});
