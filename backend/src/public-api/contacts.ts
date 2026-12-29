import { mapTexts } from './stake-address';

// Bounded, so that one endless word cannot keep a pod busy.
const EMAIL = /[\w.%+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
/**
 * A payment address in bech32, in the base58 of the Byron era, or in hex: one
 * header byte and one or two 28-byte hashes. A transaction hash is longer than one
 * and shorter than two.
 */
const PAYMENT_ADDRESS =
  /addr(?:_test)?1[02-9ac-hj-np-z]{50,}|\b(?:Ae2|DdzFF|37bt)[1-9A-HJ-NP-Za-km-z]{50,}|(?<![0-9a-f])[0-7][01][0-9a-f]{56}(?:[0-9a-f]{56})?(?![0-9a-f])/gi;

export const REMOVED_EMAIL = '[email address removed]';
export const REMOVED_PAYMENT_ADDRESS = '[payment address removed]';

/** The same value with every email and payment address in its texts replaced. */
export const withoutContacts = <T>(value: T): T =>
  mapTexts(value, (text) =>
    text
      .replace(EMAIL, REMOVED_EMAIL)
      .replace(PAYMENT_ADDRESS, REMOVED_PAYMENT_ADDRESS),
  );
