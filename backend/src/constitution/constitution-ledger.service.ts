import { HttpService } from '@nestjs/axios';
import { Inject, Injectable } from '@nestjs/common';
import { ledgerConstitution } from './constitution-source';
import type {
  ConstitutionNetwork,
  LedgerConstitution,
} from './constitution.types';

const urls: Record<ConstitutionNetwork, string> = {
  mainnet: 'https://api.koios.rest/api/v1/ogmios',
  preview: 'https://preview.koios.rest/api/v1/ogmios',
};

@Injectable()
export class ConstitutionLedgerService {
  private readonly reads = new Map<
    ConstitutionNetwork,
    {
      until: number;
      value: Promise<LedgerConstitution | null>;
    }
  >();

  constructor(@Inject(HttpService) private readonly http: HttpService) {}

  read(network: ConstitutionNetwork): Promise<LedgerConstitution | null> {
    const cached = this.reads.get(network);
    if (cached && Date.now() < cached.until) return cached.value;
    const entry = {
      until: Infinity,
      value: this.query(network).then((value) => {
        entry.until = Date.now() + (value ? 15_000 : 3_000);
        return value;
      }),
    };
    this.reads.set(network, entry);
    return entry.value;
  }

  private async query(
    network: ConstitutionNetwork,
  ): Promise<LedgerConstitution | null> {
    try {
      const { data } = await this.http.axiosRef.post<unknown>(
        urls[network],
        {
          jsonrpc: '2.0',
          id: 'constitution',
          method: 'queryLedgerState/constitution',
        },
        {
          timeout: 3000,
          signal: AbortSignal.timeout(3000),
          maxRedirects: 0,
          maxContentLength: 16_384,
        },
      );
      return ledgerConstitution(data);
    } catch {
      return null;
    }
  }
}
