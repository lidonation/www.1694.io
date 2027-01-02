import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import { ConfigService } from '@nestjs/config';
import { readActionEntity } from '../entity-registry/entity-attribution.reader';
import {
  catalystGroupsFor,
  hasCatalystProposals,
} from '../entity-registry/catalyst-groups';
import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { GovernanceService } from 'src/governance/governance.service';
import { actionFacts, findAction } from './action-facts';
import { readKindOfWork } from '../kinds-of-work/kinds-of-work.reader';
import { readActionTracking } from '../treasury-matches/action-tracking.reader';
import { actionTreasury, readActionFunding } from './governance-action-funding';
import { readSundaeEvidence } from '../treasury-contracts/milestone-evidence';
import { readTreasuryRecord } from '../treasury-contracts/treasury-record.reader';
import { ActionForceService } from './action-force.service';
import type { IndexedAction } from './governance-action-record.sql';
import { isMainnetNetChangeLimitAction } from './net-change-limit-actions';
import { GatewayActions } from 'src/governance/gateway-actions';
import { GatewayVotes } from 'src/governance/gateway-votes';
import type { GovernanceActionRecord } from './governance-action-record.types';

@Injectable()
export class GovernanceActionRecordService {
  constructor(
    @Inject(RuntimeConfigService)
    private readonly runtime: Pick<RuntimeConfigService, 'isEnabled'>,
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly governance: GovernanceService,
    private readonly config: ConfigService,
    private readonly gateway: GatewayActions,
    private readonly votes: GatewayVotes,
    private readonly forces: ActionForceService,
  ) {}

  async read(input: string): Promise<GovernanceActionRecord> {
    const found = await findAction(input, this.governance, this.gateway);
    const { ref, action } = found;

    const network = this.config.get<string>('CARDANO_NETWORK');
    const [
      tallies,
      funding,
      entity,
      turnout,
      force,
      tracking,
      live,
      kindOfWork,
    ] = await Promise.all([
      this.votes.tallies([action.id], {
        includeCommitteeNonVoters: true,
        includeUnavailable: true,
      }),
      readActionFunding(this.db, ref),
      readActionEntity(this.db, network, ref),
      this.runtime.isEnabled('action-turnout-source')
        ? this.votes.turnout(action).catch(() => null)
        : null,
      action.status === 'enacted' ? this.forces.read(ref) : null,
      action.status === 'enacted' && action.type === 'treasury-withdrawal'
        ? readActionTracking(this.db, network, ref)
        : null,
      network === 'mainnet' &&
      action.status === 'enacted' &&
      action.type === 'treasury-withdrawal'
        ? Promise.all([
            readTreasuryRecord(this.db, [ref]),
            readSundaeEvidence(this.db, ref),
          ])
        : null,
      network === 'mainnet' && action.type === 'treasury-withdrawal'
        ? readKindOfWork(this.db, network, {
            subject: 'action',
            instanceId: null,
            ref,
          })
        : null,
    ]);
    const [contracts, sundae] = live ?? [null, null];
    return {
      ...actionFacts(found, tallies.get(action.id)),
      isMandate: funding.origin.mandates.length > 0,
      ...(action.type === 'info' &&
      network === 'mainnet' &&
      isMainnetNetChangeLimitAction(ref)
        ? { isNetChangeLimit: true }
        : {}),
      force,
      ...(turnout ? { turnout } : {}),
      treasury: actionTreasury(
        action,
        contracts,
        network,
        tracking,
        sundae,
        kindOfWork,
      ),
      origin: funding.origin,
      identity: {
        txHash: action.tx_hash,
        certIndex: action.cert_index,
        depositLovelace: action.deposit_lovelace,
        depositState: depositState(action),
        depositReturnAddress: action.return_stake_address,
        entity: entity && {
          ...entity,
          catalystGroup: catalystGroupsFor(entity.slug)[0]?.slug ?? null,
          hasCatalystProposals: hasCatalystProposals(entity.slug),
        },
      },
    };
  }
}

function depositState(
  action: IndexedAction,
): GovernanceActionRecord['identity']['depositState'] {
  if (action.deposit_lovelace === null) return 'unknown';
  if (action.status === 'voting' || action.status === 'ratified') return 'held';
  if (action.status === 'expired' && action.expired_epoch === null)
    return 'unknown';
  return 'released';
}
