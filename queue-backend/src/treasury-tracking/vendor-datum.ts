import {
  PlutusData,
  type ConstrPlutusData,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { addTo, type Amounts } from './treasury-ledger.types';

/** One payout in a vendor contract's datum. */
export interface Payout {
  /** When it can be claimed, in milliseconds. */
  claimFrom: number;
  amounts: Amounts;
  paused: boolean;
}

const MAX_TIME = 8.64e15; // The latest time a Date can hold.

const constructor = (data: PlutusData, fields: number): ConstrPlutusData => {
  const value = data.as_constr_plutus_data();
  if (value?.data().len() !== fields) throw new Error('Not a vendor datum');
  return value;
};
const integer = (data: PlutusData) => BigInt(data.as_integer().to_str());

/** The entries of a map keyed by byte strings, with each key in hex. */
function* entries(data: PlutusData): Generator<[string, PlutusData]> {
  const map = data.as_map();
  const keys = map.keys();
  for (let i = 0; i < keys.len(); i++) {
    const values = map.get(keys.get(i));
    for (let j = 0; j < values.len(); j++)
      yield [
        Buffer.from(keys.get(i).as_bytes()).toString('hex'),
        values.get(j),
      ];
  }
}

function payout(data: PlutusData): Payout {
  const fields = constructor(data, 3).data();
  const claimFrom = Number(integer(fields.get(0)));
  if (!(claimFrom >= 0 && claimFrom <= MAX_TIME)) throw new Error('Bad date');
  const amounts: Amounts = new Map();
  for (const [policy, names] of entries(fields.get(1)))
    for (const [name, quantity] of entries(names)) {
      const amount = integer(quantity);
      if (amount < 0n) throw new Error('Negative amount');
      if (amount) addTo(amounts, policy + name || 'lovelace', amount);
    }
  // `Active` and `Paused` are the only two statuses.
  const status = constructor(fields.get(2), 0).alternative().to_str();
  if (status !== '0' && status !== '1') throw new Error('Unknown status');
  return { claimFrom, amounts, paused: status === '1' };
}

type Payouts = readonly Readonly<Payout>[];

/**
 * Every run works through the whole history again, and decoding is most of that work.
 * Holds no more than the stored transactions do.
 */
const decoded = new Map<string, Payouts | null>();

/** The payouts in a vendor output's inline datum, in order; null when it is not a vendor datum. */
export function readVendorDatum(datum: string | undefined): Payouts | null {
  if (!datum) return null;
  if (!decoded.has(datum)) decoded.set(datum, decode(datum));
  return decoded.get(datum);
}

function decode(datum: string): Payouts | null {
  try {
    const fields = constructor(PlutusData.from_hex(datum), 2).data();
    const list = fields.get(1).as_list();
    return Array.from({ length: list.len() }, (_, i) => payout(list.get(i)));
  } catch {
    return null;
  }
}
