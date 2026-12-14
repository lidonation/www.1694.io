import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Item = Record<string, unknown>;
interface VectorTransaction {
  kind: string;
  metadataCborHex: string;
  payloadJson: { '17': [type: number, items: Item[]] };
}

/** The shared CIP-179 vectors of spec 26, section 17, as the tests read them. */
export interface SurveyVectors {
  sets: {
    id: string;
    questionType: number;
    transactions: VectorTransaction[];
  }[];
  sealed: {
    revealRound: number;
    revealRoundTime: number;
    paddingSize: number;
    transactions: VectorTransaction[];
  };
}

export const surveyVectors = JSON.parse(
  readFileSync(
    join(
      __dirname,
      '../../../docs/specs/ui-ux/assets/26-survey-vectors/vectors.json',
    ),
    'utf8',
  ),
) as SurveyVectors;
