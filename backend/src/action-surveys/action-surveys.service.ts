import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { CardanoSignerService } from '../auth/cardano-signer.service';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  actionRef,
  GatewayActions,
  type GatewayAction,
} from '../governance/gateway-actions';
import { platformWallet } from '../voting-center-fees/platform-wallet';
import {
  activeActions,
  assignments,
  type SurveySource,
} from './action-survey.store';
import { GatewaySurveys } from './gateway-surveys';

export const chainTip = z.object({
  slot: z.number().int().nonnegative(),
  epoch: z.number().int().nonnegative(),
});

// The public read is unauthenticated: one tip lookup serves every request for this long.
const TIP_TTL_MS = 30_000;

@Injectable()
export class ActionSurveysService {
  private tip?: { value: Promise<z.infer<typeof chainTip>>; until: number };
  /** Platform payment key hash, read from config once; undefined until then. */
  private owner?: string | null;
  constructor(
    private readonly chain: BlockfrostService,
    private readonly gateway: GatewayActions,
    private readonly surveys: GatewaySurveys,
    private readonly config: ConfigService,
    private readonly network: CardanoSignerService,
  ) {}

  private cachedTip() {
    if (this.tip && Date.now() < this.tip.until) return this.tip.value;
    const entry = {
      value: this.chain.getLatestBlock().then((block) => chainTip.parse(block)),
      until: Infinity,
    };
    this.tip = entry;
    entry.value.then(
      () => {
        entry.until = Date.now() + TIP_TTL_MS;
      },
      () => {
        if (this.tip === entry) this.tip = undefined;
      },
    );
    return entry.value;
  }

  /** The chain tip's epoch, shared by every Voting Center read for TIP_TTL_MS. */
  async currentEpoch() {
    return (await this.cachedTip()).epoch;
  }

  /** The cached tip's slot, for reads that tolerate a tip up to TIP_TTL_MS old. */
  async currentSlot() {
    return (await this.cachedTip()).slot;
  }

  source(): SurveySource {
    if (this.owner === undefined)
      this.owner =
        platformWallet(this.config, this.network)?.keyHash.to_hex() ?? null;
    return { surveys: this.surveys, owner: this.owner };
  }

  /** Open actions (or the one `ref`) with the surveys the chain attaches to each. */
  open(epoch: number, ref?: string) {
    return activeActions(this.source(), this.gateway, epoch, ref);
  }

  /** The open actions among `refs`, reading surveys for those actions only. */
  async openAmong(epoch: number, refs: ReadonlySet<string>) {
    const listedActions = (await this.gateway.openActions()).filter((a) =>
      refs.has(actionRef(a)),
    );
    return activeActions(this.source(), this.gateway, epoch, undefined, {
      listedActions,
    });
  }

  async read(ref: string) {
    const actions = await this.open(await this.currentEpoch(), ref);
    if (!actions.length)
      throw new NotFoundException('Action is not open for voting');
    const [selected] = assignments(actions);
    return { action: ref, ...selected };
  }

  async roleAssignments(
    epoch: number,
    listedActions: readonly GatewayAction[],
  ) {
    const actions = await activeActions(
      this.source(),
      this.gateway,
      epoch,
      undefined,
      { listedActions },
    );
    const selected = assignments(actions);
    return new Map(actions.map(({ ref }, i) => [ref, selected[i]]));
  }
}
