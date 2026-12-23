import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { transactionConfirmations } from './proof-evidence';
import { WalletLinkProof } from './wallet-link-proof';
import { WalletLinkProofRepository } from './wallet-link-proof.repository';

/** Recurring: finds and checks the transactions that answer script-address challenges (#520). */
@Injectable()
@Processor(Queues.WALLET_LINK_PROOF, { metrics: WORKER_METRICS })
export class WalletLinkProofWorker extends WorkerHost {
  private readonly logger = new Logger(WalletLinkProofWorker.name);
  private readonly proof: WalletLinkProof;

  constructor(
    @InjectDataSource('default') db: DataSource,
    chain: BlockfrostService,
    private readonly config: ConfigService,
  ) {
    super();
    this.proof = new WalletLinkProof(chain, new WalletLinkProofRepository(db));
  }

  async process() {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (network !== 'mainnet' && network !== 'preview')
      return { skipped: 'network' };
    const confirmations = transactionConfirmations(
      network,
      this.config.get<string>('WALLET_LINK_MAINNET_CONFIRMATIONS'),
    );
    // No approved depth on this network: nothing is linked by transaction.
    if (confirmations === null) return { skipped: 'confirmations' };
    const result = await this.proof.run(network, confirmations);
    if (result.found || result.linked || result.review || result.refused)
      this.logger.log(
        JSON.stringify({ action: 'wallet_link_proof_run', ...result }),
      );
    return result;
  }
}
