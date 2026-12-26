import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startArchiveFixture } from '../browser-archive.mjs';

const hash = 'a'.repeat(64);
const path = `/surveys/${hash}`;

test('shared browser archive serves survey detail, hash mismatch and unavailable states', async () => {
  const archive = await startArchiveFixture('http://127.0.0.1:0');
  const read = (suffix) => fetch(archive.origin + path + suffix);
  try {
    const inline = await read('/0');
    assert.equal(inline.status, 200);
    const { data } = await inline.json();
    assert.equal(data.tx_hash, hash);
    assert.equal(data.survey_index, 0);
    assert.equal(data.title, 'Preview fixture');
    assert.equal(data.questions[0].prompt, 'Should we continue?');
    assert.deepEqual(data.questions[0].options, ['Yes', 'No']);
    const external = await (await read('/1')).json();
    assert.equal(external.data.survey_index, 1);
    assert.equal(external.data.content_anchor.hash, hash);
    assert.equal(external.data.questions[0].options, null);
    assert.deepEqual(await (await read('/1/presentation')).json(), {
      status: 'mismatch', document: null,
    });
    assert.equal((await read('/2')).status, 503);
    const answer = await read('/3');
    assert.equal(answer.status, 200);
    const { data: answerData } = await answer.json();
    assert.equal(answerData.survey_index, 3);
    assert.deepEqual(answerData.questions, [{
      question_index: 0,
      type_tag: 3,
      required: true,
      prompt: 'Rank the options',
      option_count: 2,
      options: ['First', 'Second'],
      spec: { minRanked: 1, maxRanked: 2 },
    }]);
    const sealed = await (await read('/5')).json();
    assert.equal(sealed.data.status, 'sealed');
    const verified = await (await read('/5/presentation')).json();
    assert.equal(verified.status, 'verified');
    assert.equal(verified.document.questions.length, sealed.data.questions.length);
    assert.equal((await read('/4')).status, 404);
  } finally {
    await archive.close();
  }
});
