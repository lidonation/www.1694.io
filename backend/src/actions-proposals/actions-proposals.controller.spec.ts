import { describe, test, expect, vi } from 'vitest';
import { listActionsProposalsQuerySchema } from './actions-proposals.schemas';
import { ActionsProposalsController } from './actions-proposals.controller';
import { ActionsProposalsService } from './actions-proposals.service';

describe('ActionsProposalsController cycle freshness', () => {
  test('forwards cycle identity without a threshold or age heuristic', async () => {
    const getDatasetFreshness = vi.fn();
    const controller = new ActionsProposalsController({
      getDatasetFreshness,
    } as unknown as ActionsProposalsService);
    const query = listActionsProposalsQuerySchema.parse({
      group: 'amaru',
      cycle: 'round-1',
      page: 1,
      search: '',
      sort: 'updatedAt',
      order: 'desc',
    });
    await controller.getFreshness(query);
    expect(getDatasetFreshness).toHaveBeenCalledWith(query);
  });
});
