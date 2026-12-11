import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { describe, expect, it } from 'vitest';
import { csvFilename, recordCsv } from './record-csv';
import type { CsvRows } from './record-csv.contract';

const hash = 'ab'.repeat(32);
const drep = DRep.new_key_hash(
  Ed25519KeyHash.from_hex('ab'.repeat(28)),
).to_bech32(true);
const date = new Date('2026-12-07T01:10:00+03:00');
const time = new Date('2026-12-06T15:00:00-03:00');
const cid = `ipfs://Qm${'a'.repeat(44)}`;
const action = 'gov_action1example';
const answer: CsvRows['answers'] = {
  action_id: action,
  action_title: '₳, "community"\nfund',
  action_type: 'TreasuryWithdrawals',
  survey: `${hash}#0`,
  survey_source: 'linked',
  answer: 'abstain',
  answered_at: time,
  answered_epoch: 612,
  response_tx: hash,
  latest: false,
  counted: false,
  excluded_reason: 'replaced',
  drep_id_when_answered: drep,
  note: { kind: 'public', uri: cid, hidden: true },
};
const vote: CsvRows['votes'] = {
  drep_id: drep,
  drep_name: ' =not a formula',
  action_id: action,
  action_title: null,
  action_type: 'TreasuryWithdrawals',
  vote: 'abstain',
  voted_at: time,
  voted_epoch: 612,
  vote_tx: hash,
  latest: true,
  rationale_uri: null,
  rationale_hash: null,
  rationale_checked: 'none',
  your_answer: 'abstain',
  match: 'matched',
};
const response: CsvRows['survey'] = {
  survey: `${hash}#0`,
  action_id: action,
  response_tx: hash,
  position: 0,
  slot: 10n,
  time,
  epoch: 612,
  role: 'stakeholder',
  credential: 'stake_test1example',
  credential_type: 'key',
  proof: 'required_signer',
  answer: 'Yes, go on',
  latest: true,
  counted: true,
  excluded_reason: null,
  stake_lovelace: 9007199254740993n,
  stake_epoch: 612,
  delegated_to: 'always_abstain',
  note: { kind: 'none' },
};

async function collect(rows: AsyncIterable<string>) {
  const lines: string[] = [];
  for await (const row of rows) lines.push(row);
  return lines;
}

describe('Voting Center CSV', () => {
  it('uses the creation day in UTC and refuses unsafe filename inputs', () => {
    expect(csvFilename({ kind: 'answers' }, date)).toBe(
      '1694io-my-answers-2026-12-06.csv',
    );
    expect(csvFilename({ kind: 'votes', drep }, date)).toBe(
      `1694io-drep-votes-${drep}-2026-12-06.csv`,
    );
    expect(csvFilename({ kind: 'survey', tx: hash, index: 0 }, date)).toBe(
      `1694io-survey-${hash}-0-responses-2026-12-06.csv`,
    );
    expect(() =>
      csvFilename({ kind: 'votes', drep: 'bad\r\nname' }, date),
    ).toThrow();
    expect(() =>
      csvFilename({ kind: 'survey', tx: hash, index: -1 }, date),
    ).toThrow();
  });

  it('keeps replaced answers with exact quoting and strips moderated and extra note data', async () => {
    const note = { ...answer.note, plaintext: 'SECRET', ciphertext: 'SEALED' };
    expect(await collect(recordCsv('answers', [{ ...answer, note }]))).toEqual([
      'action_id,action_title,action_type,survey,survey_source,answer,answered_at,answered_epoch,response_tx,latest,counted,excluded_reason,drep_id_when_answered,note,note_uri,note_hidden_by_1694io\r\n',
      `${action},"₳, ""community""\nfund",TreasuryWithdrawals,${hash}#0,linked,abstain,2026-12-06T18:00:00.000Z,612,${hash},false,false,replaced,${drep},public,,true\r\n`,
    ]);
  });

  it('exports the vote row in order and neutralizes spreadsheet text', async () => {
    expect(await collect(recordCsv('votes', [vote]))).toEqual([
      'drep_id,drep_name,action_id,action_title,action_type,vote,voted_at,voted_epoch,vote_tx,latest,rationale_uri,rationale_hash,rationale_checked,your_answer,match\r\n',
      `${drep},' =not a formula,${action},,TreasuryWithdrawals,abstain,2026-12-06T18:00:00.000Z,612,${hash},true,,,none,abstain,matched\r\n`,
    ]);
  });

  it.each(['=', '+', '-', '@', '\t', '\r'])(
    'neutralizes a survey option starting with %j',
    async (prefix) => {
      const [, row] = await collect(
        recordCsv('survey', [{ ...response, answer: `${prefix}text` }]),
      );
      expect(row).toContain(
        prefix === '\r' ? `,"'\rtext",` : `,'${prefix}text,`,
      );
    },
  );

  it('preserves the source decisions and precise lovelace in chain order, with sealed URI only', async () => {
    const old: CsvRows['survey'] = {
      ...response,
      latest: false,
      counted: false,
      excluded_reason: 'replaced',
    };
    const note = {
      kind: 'drep_only' as const,
      uri: cid,
      hidden: false as const,
      decrypted: 'secret',
    };
    async function* snapshot() {
      yield await Promise.resolve(old);
      yield { ...response, position: 1, note };
    }
    expect(await collect(recordCsv('survey', snapshot()))).toEqual([
      'survey,action_id,response_tx,position,slot,time,epoch,role,credential,credential_type,proof,answer,latest,counted,excluded_reason,stake_lovelace,stake_epoch,delegated_to,note,note_uri,note_hidden_by_1694io\r\n',
      `${hash}#0,${action},${hash},0,10,2026-12-06T18:00:00.000Z,612,stakeholder,stake_test1example,key,required_signer,"Yes, go on",false,false,replaced,9007199254740993,612,always_abstain,none,,\r\n`,
      `${hash}#0,${action},${hash},1,10,2026-12-06T18:00:00.000Z,612,stakeholder,stake_test1example,key,required_signer,"Yes, go on",true,true,,9007199254740993,612,always_abstain,drep_only,${cid},false\r\n`,
    ]);
  });

  it('emits no note URI if the supplied value is not a bare IPFS anchor', async () => {
    const note = {
      kind: 'drep_only' as const,
      uri: 'ipfs://payload containing plaintext',
      hidden: false,
    };
    const [, row] = await collect(recordCsv('survey', [{ ...response, note }]));
    expect(row).toMatch(/,drep_only,,false\r\n$/);
  });

  it('writes the header before consuming any rows and propagates a failed read', async () => {
    async function* failing(): AsyncGenerator<CsvRows['survey']> {
      yield await Promise.reject(new Error('Unavailable snapshot'));
    }
    const rows = recordCsv('survey', failing());
    expect((await rows.next()).value).toContain('survey,action_id,response_tx');
    await expect(rows.next()).rejects.toThrow('Unavailable snapshot');
  });
});
