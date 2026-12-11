import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { describe, expect, it } from 'vitest';
import {
  DREP,
  COMMITTEE_MEMBER,
} from '../../action-surveys/action-surveys.contract';
import { CIP179_LABEL } from '../../action-surveys/cip179-metadata';
import { scriptVoteSurvey } from './script-vote-survey';

const hash = C.ScriptHash.from_hex('3a'.repeat(28));
const survey = {
  txHash: 'ab'.repeat(32),
  index: 0,
  question: 1,
  options: { yes: 0, no: 1, abstain: 2 },
  source: 'linked' as const,
};

describe.each([DREP, COMMITTEE_MEMBER] as const)(
  'survey proof for script voter role %s',
  (role) => {
    it.each(['native', 'plutus'] as const)(
      'uses vote binding for a linked %s vote',
      (kind) => {
        const result = scriptVoteSurvey(kind, hash, 'yes', survey, null, role);
        expect(result.proof).toBe('vote-binding');
        const envelope = result.metadata?.get(CIP179_LABEL).as_list();
        const response = envelope?.get(1).as_list().get(0).as_map();
        expect(response?.get_i32(2).as_int().as_i32()).toBe(role);
        const credential = response
          ?.get(C.TransactionMetadatum.new_int(C.Int.new_i32(3)))
          .as_list();
        expect(credential?.get(0).as_int().as_i32()).toBe(1);
        expect(credential?.get(1).as_bytes()).toEqual(hash.to_bytes());
      },
    );

    it.each(['pinned', 'platform'] as const)(
      'requires named native signers and omits the Plutus answer on %s surveys',
      (source) => {
        const assignment = { ...survey, source };
        const native = scriptVoteSurvey(
          'native',
          hash,
          'no',
          assignment,
          null,
          role,
        );
        expect(native.proof).toBe('required-signers');
        expect(native.metadata?.get(CIP179_LABEL)).toBeDefined();
        expect(
          scriptVoteSurvey('plutus', hash, 'no', assignment, null, role),
        ).toEqual({
          proof: 'unavailable',
        });
      },
    );

    it('distinguishes an omitted answer from an unprovable one', () => {
      expect(
        scriptVoteSurvey('plutus', hash, 'abstain', null, null, role),
      ).toEqual({
        proof: 'none',
      });
    });
  },
);
