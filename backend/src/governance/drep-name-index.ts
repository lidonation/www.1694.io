import { Inject, Injectable } from '@nestjs/common';
import {
  DREP_NAMES_KEY,
  foldDrepName,
  type RecoveredDrepName,
} from '../governance-core/governance/drep-names';
import { CHAIN_CACHE, type ChainCache } from './gateway-actions';
import {
  matchesFilters,
  type DRepSearchHit,
  type SearchFilters,
} from './gateway-governance-search';

type DrepFilters = Extract<SearchFilters, { type: 'drep' }>;

const compare = (a: bigint, b: bigint) => {
  if (a === b) return 0;
  return a < b ? -1 : 1;
};
const liveStake = ({ hit }: RecoveredDrepName) =>
  BigInt(hit.live_stake?.lovelace ?? 0);
const comparators: Record<
  NonNullable<DrepFilters['sort']>,
  (a: RecoveredDrepName, b: RecoveredDrepName) => number
> = {
  name: (a, b) => a.name.localeCompare(b.name),
  voting_power: (a, b) => compare(BigInt(a.amount), BigInt(b.amount)),
  live_stake: (a, b) => compare(liveStake(a), liveStake(b)),
};

/** Searches the DRep names the queue recovered (#815); the gateway's index lacks them. */
@Injectable()
export class DrepNameIndex {
  constructor(@Inject(CHAIN_CACHE) private readonly cache: ChainCache) {}

  /** Never throws: without the list, search has the gateway's results only. */
  async search(q: string, filters: DrepFilters): Promise<DRepSearchHit[]> {
    const wanted = foldDrepName(q);
    if (!wanted) return [];
    const names = await this.cache
      .get<RecoveredDrepName[]>(DREP_NAMES_KEY)
      .catch(() => null);
    const direction = filters.order === 'asc' ? 1 : -1;
    const sort = comparators[filters.sort ?? 'voting_power'];
    return (names ?? [])
      .filter(
        ({ hit, name }) =>
          name.includes(wanted) && matchesFilters(hit, filters),
      )
      .sort((a, b) => direction * sort(a, b) || (a.hit.id < b.hit.id ? -1 : 1))
      .map(({ hit }) => hit);
  }
}
