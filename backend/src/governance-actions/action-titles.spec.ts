import { describe, expect, it, vi } from 'vitest';
import type { GatewayActions } from 'src/governance/gateway-actions';
import { withActionTitles } from './action-titles';

const TX = 'a'.repeat(64);
const row = (index: number, title: string | null) => ({
  ref: `${TX}#${index}`,
  title,
});

function gateway(titles: Record<number, string | null>) {
  const actions = new Map(
    Object.keys(titles).map((i) => [
      `${TX}#${i}`,
      {
        tx_hash: TX,
        cert_index: Number(i),
        governance_type: 'info_action',
        anchor_url: 'ipfs://bafy',
        anchor_hash: 'b'.repeat(64),
        submitted_at: null,
        status: 'active',
      },
    ]),
  );
  const byIds = vi.fn((refs: string[]) =>
    Promise.resolve(
      new Map(
        refs.flatMap((r) => (actions.has(r) ? [[r, actions.get(r)]] : [])),
      ),
    ),
  );
  return {
    byIds,
    anchor: vi.fn((action: { cert_index: number }) =>
      Promise.resolve({
        state: 'match',
        document: { body: { title: titles[action.cert_index] } },
      }),
    ),
  } as unknown as GatewayActions & { byIds: typeof byIds };
}

const byIdsOf = (g: { byIds: ReturnType<typeof vi.fn> }) => g.byIds;

const fill = (g: GatewayActions | undefined, rows: ReturnType<typeof row>[]) =>
  withActionTitles(
    g,
    rows,
    (r) => r.ref,
    (r) => r.title,
    (r, title) => ({ ...r, title }),
  );

describe('withActionTitles', () => {
  it('fills a missing title from the action anchor, as the actions list does', async () => {
    const g = gateway({ 0: 'Treasury withdrawal for Amaru' });
    expect(await fill(g, [row(0, null)])).toEqual([
      row(0, 'Treasury withdrawal for Amaru'),
    ]);
  });

  it('keeps titles the row already has and reads only the missing ones', async () => {
    const g = gateway({ 1: 'From anchor' });
    const result = await fill(g, [row(0, 'From gateway'), row(1, '  ')]);
    expect(result).toEqual([row(0, 'From gateway'), row(1, 'From anchor')]);
    expect(byIdsOf(g)).toHaveBeenCalledWith([`${TX}#1`]);
  });

  it('leaves rows untouched when nothing is missing, there is no gateway, or the read fails', async () => {
    const g = gateway({});
    expect(await fill(g, [row(0, 'Has title')])).toEqual([row(0, 'Has title')]);
    expect(byIdsOf(g)).not.toHaveBeenCalled();
    expect(await fill(undefined, [row(0, null)])).toEqual([row(0, null)]);
    byIdsOf(g).mockRejectedValueOnce(new Error('gateway down'));
    expect(await fill(g, [row(0, null)])).toEqual([row(0, null)]);
  });
});
