import { DataSource } from 'typeorm/data-source/DataSource';
import { describe, expect, it, vi } from 'vitest';

describe('TypeORM CLI datasource', () => {
  it('does not initialize on import; the CLI owns its connection lifecycle', async () => {
    const initialize = vi
      .spyOn(DataSource.prototype, 'initialize')
      .mockReturnValue(Promise.resolve({} as DataSource));
    try {
      await import('./typeorm.config.js');
      expect(initialize).not.toHaveBeenCalled();
    } finally {
      initialize.mockRestore();
    }
  });
});
