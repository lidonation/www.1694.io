import { describe, expect, it, vi } from 'vitest';
import type { VoterOgWatch } from 'src/og-images/voter-og.watch';
import { VoterController } from './voter.controller';
import type { VoterService } from './voter.service';

describe('voter controller', () => {
  it('reports each served voter to the share-image watch and returns it unchanged', async () => {
    const voter = { stake_address: 'stake1x', current_delegation: null };
    const service = { getVoter: vi.fn(async () => voter) };
    const watch = { served: vi.fn(() => true) };
    const controller = new VoterController(
      service as unknown as VoterService,
      watch as unknown as VoterOgWatch,
    );
    await expect(controller.getVoter('stake1x')).resolves.toBe(voter);
    expect(watch.served).toHaveBeenCalledWith(voter);
  });

  it('does not count the OG worker reading a voter to render it', async () => {
    const service = { getVoter: vi.fn(async () => ({})) };
    const watch = { served: vi.fn() };
    const controller = new VoterController(
      service as unknown as VoterService,
      watch as unknown as VoterOgWatch,
    );
    await controller.getVoter('stake1x', '1');
    expect(watch.served).not.toHaveBeenCalled();
  });

  it('reports nothing when the voter is not found', async () => {
    const service = {
      getVoter: vi.fn(async () => {
        throw new Error('not found');
      }),
    };
    const watch = { served: vi.fn() };
    const controller = new VoterController(
      service as unknown as VoterService,
      watch as unknown as VoterOgWatch,
    );
    await expect(controller.getVoter('stake1x')).rejects.toThrow();
    expect(watch.served).not.toHaveBeenCalled();
  });
});
