import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { GovernanceSessionService } from '../auth/governance-session.service';
import { DelegatorRecordController } from './delegator-record.controller';
import type { DelegatorRecordService } from './delegator-record.service';

const setup = () => {
  const require = vi.fn();
  const read = vi.fn();
  const controller = new DelegatorRecordController(
    { require } as unknown as GovernanceSessionService,
    { read } as unknown as DelegatorRecordService,
  );
  return { require, read, controller, request: {} as Request };
};

describe('delegator record access', () => {
  it('uses only the eligible delegator identity from the governance cookie', async () => {
    const { require, read, controller, request } = setup();
    require.mockResolvedValue({
      credential: 'stake_session',
      delegatedTo: 'drep_session',
    });
    await controller.read(request);
    expect(require).toHaveBeenCalledWith(request, 'delegator');
    expect(read).toHaveBeenCalledWith('stake_session', 'drep_session');
  });

  it.each([new UnauthorizedException(), new ForbiddenException()])(
    'does not read records for %s',
    async (error) => {
      const { require, read, controller, request } = setup();
      require.mockRejectedValue(error);
      await expect(controller.read(request)).rejects.toBe(error);
      expect(read).not.toHaveBeenCalled();
    },
  );
});
