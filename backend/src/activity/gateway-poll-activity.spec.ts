import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { readPollEvents, pollEventId } from './gateway-poll-activity';
// Pulse overrides the 5-minute gateway default with a 60s cache (PULSE_CACHE).

const sample = {
  kind: 'poll_response',
  tx_hash: 'b'.repeat(64),
  index: 0,
  survey_tx_hash: 'a'.repeat(64),
  survey_index: 1,
  title: 'Protocol poll',
  at: 1_800_000_000,
  epoch: 100,
};
function fixture(...pages: unknown[]) {
  const readGatewayGovernance = vi.fn();
  for (const page of pages) readGatewayGovernance.mockResolvedValueOnce(page);
  return { readGatewayGovernance };
}
const chain = (obj: unknown) => obj as BlockfrostService;

describe('survey activity gateway contract', () => {
  it('projects only feed-safe fields and follows verified DRep pagination', async () => {
    const source = fixture(
      {
        data: [{ ...sample, ciphertext: 'secret', evidence: 'proof' }],
        next_cursor: 'page-2',
      },
      { data: [{ ...sample, index: 1 }] },
    );
    const rows = await readPollEvents(chain(source), {
      drep: 'drep1test',
      order: 'desc',
    });
    expect(rows[0]).toEqual(sample);
    expect(rows.map(pollEventId)).toEqual([
      `${sample.tx_hash}:0`,
      `${sample.tx_hash}:1`,
    ]);
    expect(source.readGatewayGovernance).toHaveBeenLastCalledWith(
      'surveys/activity',
      { drep: 'drep1test', order: 'desc', limit: 100, after: 'page-2' },
      undefined,
      { ttl: 60 },
    );
  });

  it('reads past equal timestamp ties, excluding the next timestamp', async () => {
    const source = fixture(
      { data: [sample], next_cursor: 'page-2' },
      {
        data: [
          { ...sample, index: 1 },
          { ...sample, index: 2, at: sample.at - 1 },
        ],
      },
    );
    const rows = await readPollEvents(
      chain(source),
      { order: 'desc' },
      (rows, at) => rows.length > 0 && at < sample.at,
    );
    expect(rows.map((r) => r.index)).toEqual([0, 1]);
  });

  it('does not silently accept repeated events or publications in DRep scope', async () => {
    await expect(
      readPollEvents(chain(fixture({ data: [sample, sample] })), {
        order: 'desc',
      }),
    ).rejects.toMatchObject({ status: 503 });
    await expect(
      readPollEvents(
        chain(fixture({ data: [{ ...sample, kind: 'poll_published' }] })),
        { drep: 'drep1test', order: 'desc' },
      ),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('asks the gateway for one kind and rejects a row of another', async () => {
    const published = {
      ...sample,
      kind: 'poll_published',
      survey_tx_hash: sample.tx_hash,
      survey_index: sample.index,
    };
    const source = fixture({ data: [published] });
    await expect(
      readPollEvents(chain(source), { order: 'desc', kind: 'poll_published' }),
    ).resolves.toEqual([published]);
    expect(source.readGatewayGovernance).toHaveBeenCalledWith(
      'surveys/activity',
      { order: 'desc', kind: 'poll_published', limit: 100 },
      undefined,
      { ttl: 60 },
    );
    await expect(
      readPollEvents(chain(fixture({ data: [sample] })), {
        order: 'desc',
        kind: 'poll_published',
      }),
    ).rejects.toMatchObject({ status: 503 });
  });
});
