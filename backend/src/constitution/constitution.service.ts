import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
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
}
