import type {
  ChecklistActionType,
  ChecklistItem,
} from './constitutionChecklist.types';

export const constitutionChecklistV1 = {
  version: 1,
  anchorHash:
    'b368bdad83c727bbfe86425575233fb914eb76d05d89497f7790cf007fd95f52',
  inForceFromEpoch: 609,
  mainnetVersionId: '2.4',
  common: [
    {
      id: 'common.anchor',
      message: 'common-anchor',
      citations: [{ article: 'II', section: 6, clause: 1 }],
    },
    {
      id: 'common.document',
      message: 'common-document',
      citations: [{ article: 'II', section: 6, clause: 2 }],
    },
    {
      id: 'common.tenets',
      message: 'common-tenets',
      citations: [{ article: 'I', section: 1 }],
    },
  ],
  byType: {
    'treasury-withdrawal': [
      {
        id: 'treasury-withdrawal.purpose',
        message: 'treasury-withdrawal-purpose',
        citations: [{ article: 'II', section: 7, clause: 1 }],
      },
      {
        id: 'treasury-withdrawal.prior-funds',
        message: 'treasury-withdrawal-prior-funds',
        citations: [{ article: 'II', section: 7, clause: 2 }],
      },
      {
        id: 'treasury-withdrawal.net-change',
        message: 'treasury-withdrawal-net-change',
        citations: [
          { article: 'II', section: 7, clause: 3 },
          {
            appendix: 'I',
            section: '3',
            guardrail: 'TREASURY-01a',
            through: 'TREASURY-02a',
            distinct: true,
          },
        ],
      },
      {
        id: 'treasury-withdrawal.audit-allocation',
        message: 'treasury-withdrawal-audit-allocation',
        citations: [{ article: 'II', section: 7, clause: 4 }],
      },
      {
        id: 'treasury-withdrawal.administrators',
        message: 'treasury-withdrawal-administrators',
        citations: [{ article: 'II', section: 7, clause: 5 }],
      },
      {
        id: 'treasury-withdrawal.accounts',
        message: 'treasury-withdrawal-accounts',
        citations: [{ article: 'II', section: 7, clause: 6 }],
      },
      {
        id: 'treasury-withdrawal.ada',
        message: 'treasury-withdrawal-ada',
        citations: [{ appendix: 'I', section: '3', guardrail: 'TREASURY-03a' }],
      },
    ],
    'parameter-change': [
      {
        id: 'parameter-change.named',
        message: 'parameter-change-named',
        citations: [{ appendix: 'I', section: '2', guardrail: 'PARAM-01' }],
      },
      {
        id: 'parameter-change.bounds',
        message: 'parameter-change-bounds',
        citations: [{ appendix: 'I', section: '2.1', through: '2.5' }],
      },
      {
        id: 'parameter-change.review',
        message: 'parameter-change-review',
        citations: [{ article: 'II', section: 6, clause: 3 }],
      },
      {
        id: 'parameter-change.immutable',
        message: 'parameter-change-immutable',
        citations: [{ appendix: 'I', section: '2.7' }],
      },
    ],
    'hard-fork': [
      {
        id: 'hard-fork.sequence',
        message: 'hard-fork-sequence',
        citations: [
          {
            appendix: 'I',
            section: '4',
            guardrail: 'HARDFORK-01',
            through: 'HARDFORK-03',
          },
        ],
      },
      {
        id: 'hard-fork.stake',
        message: 'hard-fork-stake',
        citations: [{ appendix: 'I', section: '4', guardrail: 'HARDFORK-04a' }],
      },
      {
        id: 'hard-fork.parameters',
        message: 'hard-fork-parameters',
        citations: [
          {
            appendix: 'I',
            section: '4',
            guardrail: 'HARDFORK-05',
            through: 'HARDFORK-07',
          },
        ],
      },
      {
        id: 'hard-fork.cost-model',
        message: 'hard-fork-cost-model',
        citations: [{ appendix: 'I', section: '4', guardrail: 'HARDFORK-08' }],
      },
      {
        id: 'hard-fork.review',
        message: 'hard-fork-review',
        citations: [{ article: 'II', section: 6, clause: 3 }],
      },
    ],
    'committee-update': [
      {
        id: 'committee-update.ratified',
        message: 'committee-update-ratified',
        citations: [
          { appendix: 'I', section: '5', guardrail: 'UPDATE-CC-01a' },
        ],
      },
      {
        id: 'committee-update.terms',
        message: 'committee-update-terms',
        citations: [{ article: 'III', section: 2 }],
      },
      {
        id: 'committee-update.election',
        message: 'committee-update-election',
        citations: [{ article: 'III', section: 3, clause: 2, endClause: 3 }],
      },
    ],
    'new-constitution': [
      {
        id: 'new-constitution.script',
        message: 'new-constitution-script',
        citations: [
          { appendix: 'I', section: '6', guardrail: 'NEW-CONSTITUTION-02' },
        ],
      },
      {
        id: 'new-constitution.guardrails',
        message: 'new-constitution-guardrails',
        citations: [
          { appendix: 'I', section: '6', guardrail: 'NEW-CONSTITUTION-01a' },
        ],
      },
    ],
    'no-confidence': [
      {
        id: 'no-confidence.effect',
        message: 'no-confidence-effect',
        citations: [{ article: 'III', section: 3, clause: 1 }],
      },
    ],
    info: [],
  },
} satisfies {
  version: number;
  anchorHash: string;
  inForceFromEpoch: number;
  mainnetVersionId: string;
  common: readonly ChecklistItem[];
  byType: Record<ChecklistActionType, readonly ChecklistItem[]>;
};
