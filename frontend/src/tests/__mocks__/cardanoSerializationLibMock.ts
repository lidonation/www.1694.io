/**
 * Test double for `@emurgo/cardano-serialization-lib-asmjs`.
 *
 * The real package is a large asm.js bundle that no unit test needs to
 * execute. `vitest.config.mts` aliases the package to this stub; add named
 * exports here as tests require them.
 */
import { vi } from 'vitest';

export const Address = {
  from_bech32: vi.fn(),
  from_bytes: vi.fn(),
};

export default { Address };
