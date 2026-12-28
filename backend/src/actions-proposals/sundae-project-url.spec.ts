import { describe, expect, it } from 'vitest';
import details from '../funding-groups/data/proposal-details-2026-11-19.json';
import { proposalDetailInputSchema } from './proposal-detail.contract';
import { sundaeProjectUrl } from './sundae-project-url';

const first = '9e65e4ed7d6fd86fc4827d2b45da6d2c601fb920e8bfd794b8ecc619';
const second = '51486a2f1496d4d3a688a9b111971aa9b731ed045d900b601345ca4e';

describe('Sundae project addresses (#865)', () => {
  it.each([
    ['EC-0011-25 EC-0005-25', 'EC-0011-25%20EC-0005-25'],
    ['EC-0013(6,10,4)-25', 'EC-0013%286%2C10%2C4%29-25'],
    ['EMI-0006a-25&EMI-0006b-25', 'EMI-0006a-25%26EMI-0006b-25'],
  ])('encodes %s as one path segment', (id, encoded) => {
    const url = sundaeProjectUrl({ id, instance: first, onSundae: true });
    expect(url).toBe(
      `https://treasury.sundae.fi/budgets/${first}/project/${encoded}`,
    );
    expect(decodeURIComponent(new URL(url).pathname.split('/')[4])).toBe(id);
  });

  it.each([
    ['without an instance', { onSundae: true }],
    ['that Sundae does not list', { instance: first, onSundae: false }],
    ['that no reading of Sundae covers', { instance: first }],
  ])('has no address for a contract %s', (_, contract) => {
    expect(sundaeProjectUrl({ id: 'EC-0001-25', ...contract })).toBeUndefined();
  });

  it('gives every contract in the snapshot its own project address', () => {
    const contracts = details.flatMap(({ cycle, detail }) =>
      proposalDetailInputSchema
        .parse(detail)
        .contracts.map((contract) => ({ cycle, contract })),
    );
    expect(new Set(contracts.map(({ contract }) => contract.id)).size).toBe(52);
    for (const { cycle, contract } of contracts) {
      expect(contract.instance, contract.id).toBe(
        cycle === 'cardano-budget-2026' ? second : first,
      );
      expect(
        new URL(sundaeProjectUrl({ ...contract, onSundae: true })).pathname,
      ).toMatch(/^\/budgets\/[0-9a-f]{56}\/project\/[^/]+$/);
    }
  });
});
