import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { z } from 'zod';
import type { SurveyResponse } from './gateway-surveys';

type Answer = NonNullable<SurveyResponse['answers']>[number];
export type WeightedAnswer = { answer: Answer; weight: bigint };
const integer = z.union([z.number().int(), z.string().regex(/^-?\d{1,20}$/)]);

export function integerSqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let root = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const next = (root + n / root) / 2n;
    if (next >= root) return root;
    root = next;
  }
}

const fraction = (numerator: bigint, denominator: bigint) =>
  denominator === 0n
    ? null
    : { numerator: String(numerator), denominator: String(denominator) };

/** Fractions keep the ledger arithmetic exact until the presentation layer formats them. */
export function weightedFigures(
  type: number,
  answers: WeightedAnswer[],
  optionCount: number,
) {
  if (type === 4) {
    const values = answers
      .filter(({ weight }) => weight > 0n)
      .map(({ answer, weight }) => ({
        value: BigInt(integer.parse(answer.value)),
        weight,
      }));
    const total = values.reduce((sum, { weight }) => sum + weight, 0n);
    const sum = values.reduce(
      (sum, { value, weight }) => sum + value * weight,
      0n,
    );
    values.sort((a, b) => {
      if (a.value === b.value) return 0;
      return a.value < b.value ? -1 : 1;
    });
    let cumulative = 0n;
    // Use the lower weighted median when the cumulative weight is exactly half.
    const middle = values.find(
      ({ weight }) => (cumulative += weight) * 2n >= total,
    );
    return {
      mean: fraction(sum, total),
      median: middle ? String(middle.value) : null,
    };
  }

  if (optionCount < 1 || optionCount > 65535)
    throw new GatewayGovernanceUnavailable('survey-weighting', 200);
  const numerators = Array<bigint>(optionCount).fill(0n);
  const denominators = Array<bigint>(optionCount).fill(0n);
  let total = 0n;
  for (const { answer, weight } of answers) {
    if (type === 6 || type === 5) {
      const pairs = type === 6 ? answer.ratings : answer.points;
      if (
        !pairs ||
        new Set(pairs.map(([option]) => option)).size !== pairs.length
      )
        throw new GatewayGovernanceUnavailable('survey-weighting', 200);
      for (const [option, value] of pairs) {
        const product = weight * BigInt(integer.parse(value));
        add(numerators, option, product);
        if (type === 6) add(denominators, option, weight);
        else total += product;
      }
    } else {
      const selections: Partial<Record<number, (number | undefined)[]>> = {
        1: [answer.option],
        2: answer.options,
        3: answer.ranking?.slice(0, 1),
      };
      const options = selections[type];
      if (!options || new Set(options).size !== options.length)
        throw new GatewayGovernanceUnavailable('survey-weighting', 200);
      total += weight;
      for (const option of options) add(numerators, option, weight);
    }
  }
  if (type === 6)
    return {
      averages: numerators.map((value, option) => ({
        option,
        average: fraction(value, denominators[option]),
      })),
    };
  return {
    shares: numerators.map((value, option) => ({
      option,
      share: fraction(value, total),
    })),
  };
}

function add(totals: bigint[], option: number | undefined, amount: bigint) {
  if (option === undefined || option < 0 || option >= totals.length)
    throw new GatewayGovernanceUnavailable('survey-weighting', 200);
  totals[option] += amount;
}
