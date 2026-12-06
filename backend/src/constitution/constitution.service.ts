import {
  Inject,
  Injectable,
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
import type { ConstitutionHistory } from './constitution.types';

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
}
