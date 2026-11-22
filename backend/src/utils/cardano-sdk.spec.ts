import { describe, it, expect } from 'vitest';
import * as CSL from '@emurgo/cardano-serialization-lib-nodejs';

describe('Cardano serialization SDK compatibility', () => {
  it('round-trips witness CBOR and accepts only the signed message', () => {
    const key = CSL.PrivateKey.from_normal_bytes(new Uint8Array(32).fill(7));
    const message = new TextEncoder().encode('release-2-sdk-fixture');
    const signature = key.sign(message);
    expect(key.to_public().verify(message, signature)).toBe(true);
    expect(
      key.to_public().verify(new TextEncoder().encode('different'), signature),
    ).toBe(false);
    const witnesses = CSL.Vkeywitnesses.new();
    witnesses.add(
      CSL.Vkeywitness.new(CSL.Vkey.new(key.to_public()), signature),
    );
    const set = CSL.TransactionWitnessSet.new();
    set.set_vkeys(witnesses);
    const restored = CSL.TransactionWitnessSet.from_hex(set.to_hex());
    expect(restored.to_hex()).toBe(set.to_hex());
    expect(restored.vkeys().get(0).signature().to_hex()).toBe(
      signature.to_hex(),
    );
  });
});
