import { describe, expect, it } from 'vitest';
import { bech32 } from 'bech32';
import {
  treasuryDonorWallets,
  type DonorNameRow,
} from './treasury-donor-wallets';
import { treasuryDonationSchema } from './analytics.schemas';

describe('public donor wallet boundaries', () => {
  it('does not expose a name for a script or malformed stake credential', () => {
    const script = bech32.encode(
      'stake_test',
      bech32.toWords(Buffer.from([0xf0, ...Array<number>(28).fill(1)])),
    );
    for (const [stake, reason] of [
      [script, 'script'],
      ['invalid', 'no_stake_key'],
    ] as const) {
      const name: DonorNameRow = {
        stakeAddress: stake,
        text: 'Hidden',
        kind: 'drep',
        target: 'drep1',
        method: 'signed_message',
        provedAt: '2026-01-01T00:00:00Z',
      };
      expect(
        treasuryDonorWallets(
          [{ address: 'payer', stake_address: stake }],
          [name],
        )[0],
      ).toMatchObject({ name: null, cannotCarryName: reason });
    }
  });

  it('groups independently for each reward credential on both networks', () => {
    for (const network of [0, 1]) {
      const stakes = Array.from({ length: 20 }, (_, i) =>
        bech32.encode(
          network ? 'stake' : 'stake_test',
          bech32.toWords(
            Buffer.from([0xe0 | network, ...Array<number>(28).fill(i)]),
          ),
        ),
      );
      const addresses = stakes.flatMap((stake, i) =>
        Array.from({ length: i + 1 }, (_, n) => ({
          address: `${i}-${n}`,
          stake_address: stake,
        })),
      );
      const wallets = treasuryDonorWallets(addresses, []);
      expect(wallets).toHaveLength(stakes.length);
      wallets.forEach((wallet, i) =>
        expect(wallet).toEqual({
          address: `${i}-0`,
          additionalAddressCount: i,
          stakeAddress: stakes[i],
          name: null,
          cannotCarryName: null,
        }),
      );
    }
  });

  it('rejects the obsolete flat name and private viewer fields in the response schema', () => {
    const donation = {
      epoch: 1,
      reference: 'tx',
      transaction: 'tx',
      amount: '1',
      occurredAt: '2026-01-01T00:00:00Z',
      payingAddresses: null,
      kind: 'donation',
      depositKind: null,
      wallets: [],
    };
    expect(treasuryDonationSchema.safeParse(donation).success).toBe(true);
    expect(
      treasuryDonationSchema.safeParse({ ...donation, donorName: null })
        .success,
    ).toBe(false);
    expect(
      treasuryDonationSchema.safeParse({ ...donation, isHolder: true }).success,
    ).toBe(false);
  });
});
