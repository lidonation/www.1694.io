import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  GatewayActions,
  type GatewayAction,
} from '../governance/gateway-actions';
import {
  LOCK_ACTION_SURVEYS,
  STAKEHOLDER,
  type Pin,
} from './action-surveys.contract';
import {
  activeActions,
  assignments,
  candidates,
  matching,
  savePin,
} from './action-survey.store';
import { z } from 'zod';

export const chainTip = z.object({
  slot: z.number().int().nonnegative(),
  epoch: z.number().int().nonnegative(),
});

// The public read is unauthenticated: one tip lookup serves every request for this long.
const TIP_TTL_MS = 30_000;

@Injectable()
export class ActionSurveysService {
  private tip?: { value: Promise<z.infer<typeof chainTip>>; until: number };
  constructor(
    private readonly db: DataSource,
    private readonly chain: BlockfrostService,
    private readonly gateway: GatewayActions,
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

  async read(ref: string) {
    const epoch = await this.currentEpoch();
    return this.db.transaction('REPEATABLE READ', async (db) => {
      const actions = await activeActions(db, this.gateway, epoch, ref);
      if (!actions.length)
        throw new NotFoundException('Action is not open for voting');
      const [selected] = await assignments(db, actions);
      return { action: ref, ...selected };
    });
  }

  async roleAssignments(
    epoch: number,
    listedActions: readonly GatewayAction[],
  ) {
    return this.db.transaction('REPEATABLE READ', async (db) => {
      const actions = await activeActions(db, this.gateway, epoch, undefined, {
        listedActions,
        strictAnchors: true,
      });
      const selected = await assignments(db, actions);
      return new Map(actions.map(({ ref }, i) => [ref, selected[i]]));
    });
  }

  async pin(pin: Pin, reviewer: string) {
    const epoch = await this.currentEpoch();
    return this.db.transaction(async (db) => {
      await db.query(LOCK_ACTION_SURVEYS);
      const [action] = await activeActions(db, this.gateway, epoch, pin.action);
      if (!action) throw new NotFoundException('Action is not open for voting');
      if (!action.grace_open)
        throw new ConflictException('The six-hour pin window has closed');
      const proposed = matching(
        await candidates(db, [pin.survey]),
        pin.survey.txHash,
        pin.survey.index,
        action.expiry,
      );
      if (!proposed?.roles.includes(STAKEHOLDER))
        throw new UnprocessableEntityException(
          'Survey must be valid and public, admit Stakeholders, end at the action expiry and map to Yes, No and Abstain',
        );
      if (!(await savePin(db, this.gateway, action, pin, reviewer)))
        throw new ConflictException('The six-hour pin window has closed');
      return { pinned: pin.survey };
    });
  }
}
