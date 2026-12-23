import type { Cip179Answer } from '../../../packages/action-surveys/src/cip179-answers.contract';
import type { Survey } from '@/services/requests/surveyDetail';
import { encodeCip179AnswerPlaintext } from './cip179AnswerPlaintext';

// Refuse malformed gateway parameters before allocating; this bound already
// exceeds what fits in a Cardano transaction.
const maxPadding = 64 * 1024;

type SealedSurvey = Pick<
  Survey,
  'submission_mode' | 'drand_chain_hash' | 'drand_round' | 'padding_size'
>;

export async function sealSurveyAnswer(
  survey: SealedSurvey,
  answers: readonly Cip179Answer[],
): Promise<Uint8Array> {
  const { submission_mode, drand_chain_hash, drand_round, padding_size } =
    survey;
  if (
    submission_mode !== 1 ||
    drand_round === undefined ||
    drand_round === null ||
    !Number.isSafeInteger(drand_round) ||
    drand_round < 1 ||
    padding_size === undefined ||
    padding_size === null ||
    !Number.isSafeInteger(padding_size) ||
    padding_size < 64 ||
    padding_size > maxPadding ||
    padding_size % 64 !== 0
  ) {
    throw new Error('invalid_sealed_survey');
  }
  const encoded = encodeCip179AnswerPlaintext(answers);
  if (encoded.length > padding_size) throw new Error('sealed_answer_too_large');
  const [
    { Buffer, defaultChainInfo, mainnetClient, roundTime, timelockEncrypt },
    { decodeArmor },
  ] = await Promise.all([import('tlock-js'), import('tlock-js/age/armor')]);
  const reveal = roundTime(defaultChainInfo, drand_round);
  if (
    drand_chain_hash !== defaultChainInfo.hash ||
    !Number.isFinite(new Date(reveal).getTime()) ||
    reveal <= Date.now()
  ) {
    throw new Error('invalid_sealed_survey');
  }
  const client = mainnetClient();
  // Pin quicknet's public key and chain info without making a network request.
  const pinnedClient = {
    options: client.options,
    get: client.get.bind(client),
    latest: client.latest.bind(client),
    chain: () => ({
      baseUrl: client.chain().baseUrl,
      info: async () => defaultChainInfo,
    }),
  };
  const padded = Buffer.alloc(padding_size);
  padded.set(encoded);
  const armor = await timelockEncrypt(drand_round, padded, pinnedClient);
  // A beacon published while encrypting can already open this answer.
  if (reveal <= Date.now()) throw new Error('invalid_sealed_survey');
  return Buffer.from(decodeArmor(armor), 'binary');
}
