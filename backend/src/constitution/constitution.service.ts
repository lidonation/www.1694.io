import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GatewayActions, mapBounded } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import {
  compareOnce,
  ComparisonBudgetExceeded,
  emptyComparison,
} from './constitution-comparison';
import type { ConstitutionComparisonResponse } from './constitution-comparison.types';
import { ConstitutionComparisons } from './constitution-comparisons.service';
import {
  buildConstitutionHistory,
  type IndexedConstitutionAction,
} from './constitution-history';
import { ConstitutionLedgerService } from './constitution-ledger.service';
import { constitutionNetwork } from './constitution-source';
import { ConstitutionTexts } from './constitution-texts.service';
import type {
  ConstitutionHistory,
  ConstitutionVersionWithText,
} from './constitution.types';

@Injectable()
export class ConstitutionService {
  private readonly logger = new Logger(ConstitutionService.name);

  constructor(
    @Inject(GatewayActions) private readonly gateway: GatewayActions,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(ConstitutionLedgerService)
    private readonly ledger: ConstitutionLedgerService,
    @Inject(ConstitutionTexts) private readonly texts: ConstitutionTexts,
    @Inject(ConstitutionComparisons)
    private readonly comparisons: ConstitutionComparisons,
  ) {}

  async read(): Promise<ConstitutionHistory> {
    return (await this.readHistory()).history;
  }

  /**
   * The history, and whether a version is missing its on-chain body. A missing
   * body hides that version's anchor, so it cannot be matched to the ledger or
   * given its mainnet name; those answers wait for the body instead.
   */
  private async readHistory(): Promise<{
    history: ConstitutionHistory;
    partial: boolean;
  }> {
    const url = this.config.get<string>('CARDANO_API_URL')?.trim();
    const network = constitutionNetwork(url);
    if (!network)
      throw new ServiceUnavailableException(
        'Constitution network is not configured',
      );
    const [rows, ledger] = await Promise.all([
      this.constitutionActions(),
      this.ledger.read(network),
    ]);
    const partial = rows.some(
      (row) => row.governance_description === undefined,
    );
    const history = buildConstitutionHistory(network, rows, ledger);
    if (partial && history.ledgerStatus === 'unmatched')
      throw new ServiceUnavailableException(
        'Constitution actions are unavailable',
      );
    return { history, partial };
  }

  /** The named versions; a version hidden by a missing body is unavailable, not unknown. */
  private async findVersions(...ids: string[]) {
    const { history, partial } = await this.readHistory();
    const found = ids.flatMap((id) =>
      history.versions.filter((v) => v.id === id).slice(0, 1),
    );
    if (found.length < ids.length)
      throw partial
        ? new ServiceUnavailableException(
            'Constitution actions are unavailable',
          )
        : new NotFoundException('Constitution version not found');
    return found;
  }

  /**
   * Every `new_constitution` action with its on-chain body. A body the gateway
   * cannot read is `undefined` (an action without one is `null`).
   */
  private async constitutionActions(): Promise<IndexedConstitutionAction[]> {
    const { actions } = await this.gateway.listActions({
      type: 'new_constitution',
    });
    const proposed = actions.filter(
      (a) => a.governance_type === 'new_constitution',
    );
    return mapBounded(proposed, async (a) => ({
      tx_hash: a.tx_hash,
      cert_index: a.cert_index,
      submission_epoch: a.submitted_epoch,
      block_time: a.submitted_at === null ? null : new Date(a.submitted_at),
      ratified_epoch: a.ratified_epoch,
      enacted_epoch: a.enacted_epoch,
      expiration_epoch: a.expiration,
      expired_epoch: a.expired_epoch,
      dropped_epoch: a.dropped_epoch,
      governance_description: await this.gateway
        .description(a)
        .catch((error: unknown) => {
          this.logger.warn(
            `Constitution action body unavailable (${gatewayFailureReason(error)})`,
          );
          return undefined;
        }),
    }));
  }

  /** One version with its kept text and the result of its hash check. */
  async readVersion(id: string): Promise<ConstitutionVersionWithText> {
    const [version] = await this.findVersions(id);
    return { ...version, ...(await this.texts.read(version.anchor)) };
  }

  async compare(
    fromId: string,
    toId: string,
  ): Promise<ConstitutionComparisonResponse> {
    const [fromVersion, toVersion] = await this.findVersions(fromId, toId);
    const before = this.texts.read(fromVersion.anchor);
    const after =
      fromVersion.anchor?.hash === toVersion.anchor?.hash
        ? before
        : this.texts.read(toVersion.anchor);
    const [{ text: fromText, ...fromCheck }, { text: toText, ...toCheck }] =
      await Promise.all([before, after]);
    const versionsWithChecks = {
      from: { ...fromVersion, ...fromCheck },
      to: { ...toVersion, ...toCheck },
    };
    const unavailable: ConstitutionComparisonResponse['unavailable'] = [];
    if (fromId === toId)
      return {
        ...emptyComparison(),
        ...versionsWithChecks,
        state: 'same_version',
        unavailable,
      };
    if (!fromText) unavailable.push('from');
    if (!toText) unavailable.push('to');
    if (!fromText || !toText)
      return {
        ...emptyComparison(),
        ...versionsWithChecks,
        state: 'unavailable',
        unavailable,
      };

    const compute = () => compareOnce(fromText, toText);
    try {
      const result =
        fromCheck.textCheck === 'match' &&
        toCheck.textCheck === 'match' &&
        fromVersion.anchor &&
        toVersion.anchor
          ? await this.comparisons.keep(
              fromVersion.anchor.hash,
              toVersion.anchor.hash,
              compute,
            )
          : compute();
      const state = Object.values(result.counts).some(Boolean)
        ? 'compared'
        : 'no_differences';
      return {
        ...(state === 'compared' ? result : emptyComparison()),
        ...versionsWithChecks,
        state,
        unavailable,
      };
    } catch (error) {
      if (error instanceof ComparisonBudgetExceeded)
        throw new UnprocessableEntityException(
          'Constitution comparison exceeds the supported complexity',
        );
      throw error;
    }
  }
}
