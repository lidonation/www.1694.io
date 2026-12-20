import { Logger } from '@nestjs/common';
import type { GatewayActions } from '../governance/gateway-actions';
import { readActionSummaries } from './action-summaries';

const logger = new Logger('ActionTitles');

/**
 * The one title fallback for every screen listing actions: a title the gateway
 * row lacks is read from the action's anchor, IPFS included, as the actions list does.
 */
export async function withActionTitles<T>(
  gateway: GatewayActions | undefined,
  rows: T[],
  ref: (row: T) => string | null | undefined,
  title: (row: T) => string | null | undefined,
  apply: (row: T, title: string) => T,
): Promise<T[]> {
  const missing = [
    ...new Set(
      rows
        .filter((row) => !title(row)?.trim())
        .map((row) => ref(row)?.toLowerCase())
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  if (!gateway || !missing.length) return rows;
  try {
    const summaries = await readActionSummaries(gateway, missing, null);
    return rows.map((row) => {
      if (title(row)?.trim()) return row;
      const found = summaries.get(ref(row)?.toLowerCase() ?? '')?.title?.trim();
      return found ? apply(row, found) : row;
    });
  } catch (error) {
    logger.warn(
      `Action titles unavailable (${error instanceof Error ? error.message : 'unknown'})`,
    );
    return rows;
  }
}
