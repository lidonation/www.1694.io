import { describe, expect, it } from 'vitest';
import { timelineCoverageNetwork } from './timeline-coverage';

describe('Timeline network', () => {
  it('reads only an explicit supported network', () => {
    expect(timelineCoverageNetwork('preview')).toBe('preview');
    expect(timelineCoverageNetwork('mainnet')).toBe('mainnet');
    for (const value of [undefined, '', 'Mainnet', 'preprod', ' preview'])
      expect(timelineCoverageNetwork(value)).toBeNull();
  });
});
