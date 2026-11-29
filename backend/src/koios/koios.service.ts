import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { lastValueFrom } from 'rxjs';
import { z } from 'zod';
import { MAX_ADA_SUPPLY_LOVELACE } from 'src/common/ada-supply';
import { sumLovelaceAsAda } from 'src/governance/drep-stake.util';

/**
 * Unauthenticated native Koios API, kept apart from the Blockfrost gateway so
 * no gateway credential is ever sent to it. `KOIOS_TREASURY_URL` must be the
 * API base for the same network as the gateway.
 */
@Injectable()
export class KoiosService {
  constructor(
    private readonly configService: ConfigService,
    private readonly httpService: HttpService,
  ) {}

  isConfigured(): boolean {
    return !!this.configService.get<string>('KOIOS_TREASURY_URL')?.trim();
  }

  async getTreasuryBalance(
    epoch: number,
  ): Promise<{ balance: number; epoch: number }> {
    const base = this.configService.get<string>('KOIOS_TREASURY_URL')?.trim();
    if (!base) throw new Error('Koios treasury source is not configured');
    const url = new URL(base);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      base.includes('?') ||
      base.includes('#') ||
      !Number.isSafeInteger(epoch) ||
      epoch < 0
    ) {
      throw new Error('Invalid Koios treasury source or epoch');
    }
    const { data } = await lastValueFrom(
      this.httpService.get<unknown>(`${base.replace(/\/+$/, '')}/totals`, {
        params: { _epoch_no: epoch },
        timeout: 5000,
        maxRedirects: 0,
      }),
    );
    const [totals] = z
      .array(
        z.object({
          epoch_no: z.literal(epoch),
          treasury: z
            .string()
            .regex(/^\d+$/)
            .refine((value) => BigInt(value) <= MAX_ADA_SUPPLY_LOVELACE),
        }),
      )
      .length(1)
      .parse(data);
    return {
      balance: sumLovelaceAsAda([totals.treasury]),
      epoch: totals.epoch_no,
    };
  }
}
