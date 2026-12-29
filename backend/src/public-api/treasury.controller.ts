import { Controller } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { GatewayActions } from 'src/governance/gateway-actions';
import { GovernanceService } from 'src/governance/governance.service';
import { fetchTreasuryPots } from 'src/upkeep/shared/treasury/treasury-pots';
import { pageInfo, type RouteAnswer, type RouteInput } from './contract';
import { Input, PublicRoute } from './public-route';
import { gatewayFreshness, orUnavailable } from './strict-gateway';
import { listTreasuryTotals } from './treasury.routes';

/** The first epoch whose pots the ledger has: on mainnet, the first after Shelley began. */
const FIRST_EPOCH = { mainnet: 209, preview: 1 };

@Controller()
export class PublicTreasuryController {
  private readonly first: number;

  constructor(
    config: ConfigService,
    private readonly chain: BlockfrostService,
    private readonly actions: GatewayActions,
    private readonly governance: GovernanceService,
  ) {
    this.first =
      FIRST_EPOCH[config.get<keyof typeof FIRST_EPOCH>('CARDANO_NETWORK')];
  }

  @PublicRoute(listTreasuryTotals)
  async list(
    @Input() input: RouteInput<typeof listTreasuryTotals>,
  ): Promise<RouteAnswer<typeof listTreasuryTotals>> {
    const freshness = await gatewayFreshness(this.actions, this.governance);
    const last = Math.min(input.to ?? Infinity, freshness.epoch);
    const first = Math.max(input.from ?? 0, this.first);
    const to = last - (input.page - 1) * input.pageSize;
    const from = Math.max(first, to - input.pageSize + 1);
    // One call gives the whole page.
    const pots =
      from > to
        ? []
        : await orUnavailable(
            'Treasury totals',
            fetchTreasuryPots(this.chain, from, to),
          );
    const bounds = await this.actions.epochBounds(
      pots.map(({ epoch }) => epoch),
    );
    return {
      data: pots.reverse().map((pot) => ({
        epoch: pot.epoch,
        startedAt: bounds.get(pot.epoch).start,
        treasuryLovelace: pot.treasury,
        reservesLovelace: pot.reserves,
        feesLovelace: pot.fees,
        depositsLovelace: String(
          BigInt(pot.depositsStake) +
            BigInt(pot.depositsDrep) +
            BigInt(pot.depositsProposal),
        ),
      })),
      page: pageInfo(Math.max(0, last - first + 1), input),
      freshness,
    };
  }
}
