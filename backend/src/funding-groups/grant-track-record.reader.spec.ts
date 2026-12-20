import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { FundingGroupsService } from './funding-groups.service';
import { GrantTrackRecordReader } from './grant-track-record.reader';

function reader(findCycle: ReturnType<typeof vi.fn>) {
  return new GrantTrackRecordReader({
    findCycle,
  } as unknown as FundingGroupsService);
}

describe('GrantTrackRecordReader.rounds', () => {
  it('reads the stored rounds once for repeated callers', async () => {
    const findCycle = vi.fn().mockRejectedValue(new NotFoundException());
    const tracks = reader(findCycle);
    await tracks.rounds();
    const calls = findCycle.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    await tracks.rounds();
    await tracks.rounds();
    expect(findCycle).toHaveBeenCalledTimes(calls);
  });

  it('drops a failed read so the next caller retries', async () => {
    const findCycle = vi.fn().mockRejectedValue(new Error('db down'));
    const tracks = reader(findCycle);
    await expect(tracks.rounds()).rejects.toThrow('db down');
    findCycle.mockRejectedValue(new NotFoundException());
    await expect(tracks.rounds()).resolves.toEqual([]);
  });
});
