import { HttpService } from '@nestjs/axios';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { RequestBudget } from '../blockfrost/request-budget';
import { PacedBudget, waitOutThrottling } from './provider-pace';

/** This job's own gateway settings, by the name BlockfrostService reads them under. */
const SETTINGS = {
  CARDANO_NETWORK: 'TREASURY_TRACKING_NETWORK',
  CARDANO_API_URL: 'TREASURY_TRACKING_API_URL',
  CARDANO_API_PROJECT_ID: 'TREASURY_TRACKING_API_PROJECT_ID',
} as const;

/** Reads only: Preview holds a Mainnet key, and nothing here may submit with it. */
export type TreasuryChain = Pick<
  BlockfrostService,
  | 'getAddressAssetUtxos'
  | 'getAddressTransactions'
  | 'getAddressUtxoPage'
  | 'getAssetAddresses'
  | 'getBlock'
  | 'getLatestBlock'
  | 'getScriptCbor'
  | 'getScriptDatum'
  | 'getStakeAddressInfo'
  | 'getTransaction'
  | 'getTransactionMetadata'
  | 'getTransactionRedeemers'
  | 'getTransactionsByMetadataLabel'
  | 'getTransactionUtxos'
  | 'getTransactionWithdrawals'
  | 'readGatewayGovernance'
>;

export interface TreasurySourceTarget {
  network: 'mainnet' | 'preview';
  chain: TreasuryChain;
}

/** The chain the tracked contracts are on, which on Preview is not the site's own (#864). */
@Injectable()
export class TreasurySource {
  private opened?: TreasurySourceTarget;

  constructor(
    private readonly config: ConfigService,
    private readonly http: HttpService,
    @Inject(PacedBudget) private readonly budget: RequestBudget,
  ) {}

  /** Null while any setting is missing, which switches tracking off. */
  open(): TreasurySourceTarget | null {
    if (this.opened) return this.opened;
    const setting = (name: string) => this.config.get<string>(name)?.trim();
    if (Object.values(SETTINGS).some((name) => !setting(name))) return null;
    const network = setting(SETTINGS.CARDANO_NETWORK);
    if (network !== 'mainnet' && network !== 'preview')
      throw new Error(`${SETTINGS.CARDANO_NETWORK} must be mainnet or preview`);
    const config = {
      get: (name: string) =>
        name in SETTINGS
          ? setting(SETTINGS[name as keyof typeof SETTINGS])
          : this.config.get<string>(name),
    } as ConfigService;
    this.opened = {
      network,
      chain: waitOutThrottling(
        new BlockfrostService(config, this.http, this.budget),
      ),
    };
    return this.opened;
  }
}
