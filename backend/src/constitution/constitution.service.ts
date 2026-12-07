import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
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

const constitutionActionsSql = `SELECT tx_hash, cert_index, submission_epoch, block_time,
  ratified_epoch, enacted_epoch, expiration_epoch, expired_epoch, dropped_epoch, governance_description
  FROM proposals WHERE governance_type = 'new_constitution'`;

@Injectable()
export class ConstitutionService {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(ConstitutionLedgerService)
    private readonly ledger: ConstitutionLedgerService,
    @Inject(ConstitutionTexts) private readonly texts: ConstitutionTexts,
    @Inject(ConstitutionComparisons)
    private readonly comparisons: ConstitutionComparisons,
  ) {}

  async read(): Promise<ConstitutionHistory> {
    const url =
      this.config.get<string>('CARDANO_API_URL')?.trim() ||
      this.config.get<string>('BLOCKFROST_NETWORK_URL')?.trim();
    const network = constitutionNetwork(url);
    if (!network)
      throw new ServiceUnavailableException(
        'Constitution network is not configured',
      );
    const [rows, ledger] = await Promise.all([
      this.db.query<IndexedConstitutionAction[]>(constitutionActionsSql),
      this.ledger.read(network),
    ]);
    return buildConstitutionHistory(network, rows, ledger);
  }

  /** One version with its kept text and the result of its hash check. */
  async readVersion(id: string): Promise<ConstitutionVersionWithText> {
    const version = (await this.read()).versions.find((v) => v.id === id);
    if (!version) throw new NotFoundException('Constitution version not found');
    return { ...version, ...(await this.texts.read(version.anchor)) };
  }

  async compare(
    fromId: string,
    toId: string,
  ): Promise<ConstitutionComparisonResponse> {
    const { versions } = await this.read();
    const fromVersion = versions.find((v) => v.id === fromId);
    const toVersion = versions.find((v) => v.id === toId);
    if (!fromVersion || !toVersion)
      throw new NotFoundException('Constitution version not found');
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
