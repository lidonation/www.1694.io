import { encode } from 'cbor2';
import {
  cip179AnswerItems,
  type Cip179Answer,
} from '../../../packages/action-surveys/src/cip179-answers.contract';

/** Unpadded plaintext for the browser to pad and encrypt; never send it to the server. */
export function encodeCip179AnswerPlaintext(
  answers: readonly Cip179Answer[],
): Uint8Array {
  return encode(cip179AnswerItems(answers), {
    cde: true,
    simplifyNegativeZero: true,
    rejectDuplicateKeys: true,
  });
}
