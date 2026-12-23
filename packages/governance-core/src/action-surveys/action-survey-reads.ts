import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GatewayActions,
  type GatewayAction,
} from '../governance/gateway-actions';
import {
  activeActions,
  assignments,
  type SurveySource,
} from './action-survey.store';
import { GatewaySurveys } from '../../action-surveys/shared/gateway-surveys';
import { platformKeyHash } from './platform-key-hash';

/** Which survey the chain attaches to each open action. */
@Injectable()
export class ActionSurveyReads {
  /** Platform payment key hash, read from config once; undefined until then. */
  private owner?: string | null;

  constructor(
    protected readonly gateway: GatewayActions,
    protected readonly surveys: GatewaySurveys,
    protected readonly config: ConfigService,
  ) {}

  source(): SurveySource {
    if (this.owner === undefined) this.owner = platformKeyHash(this.config);
    return { surveys: this.surveys, owner: this.owner };
  }

  /** Open actions (or the one `ref`) with the surveys the chain attaches to each. */
  open(epoch: number, ref?: string) {
    return activeActions(this.source(), this.gateway, epoch, ref);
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
