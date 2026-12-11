import assert from "node:assert/strict";
import test from "node:test";
import { migrateSchedulers } from "../migrate-repeat-schedulers.mjs";

const definition = {
  queue: "stake-sync",
  id: "stake-sync-recurring",
  name: "stake-sync-job",
  pattern: "0 * * * *",
  data: {},
  opts: {},
};
const legacyKey = "e0c70ee35dbcea543912eee190766337";
function fixture({
  active = false,
  unexpected = false,
  badVerification = false,
} = {}) {
  const state = {
    rows: [
      {
        key: unexpected ? "unrecognised" : legacyKey,
        name: definition.name,
        pattern: definition.pattern,
      },
      { key: "unrelated", name: "other-job", pattern: "0 * * * *" },
    ],
    writes: [],
    closed: 0,
  };
  class Queue {
    async getRepeatableJobs() {
      return state.rows;
    }
    async getWorkers() {
      return active ? [{}] : [];
    }
    async upsertJobScheduler(id, { pattern }, { name }) {
      state.writes.push("upsert");
      state.rows = [
        ...state.rows.filter((row) => row.key !== id),
        { key: id, name, pattern },
      ];
    }
    async getJobScheduler(id) {
      return badVerification && state.writes.includes("upsert")
        ? { name: "wrong", pattern: "wrong" }
        : state.rows.find((row) => row.key === id);
    }
    async removeRepeatableByKey(key) {
      state.writes.push("remove");
      state.rows = state.rows.filter((row) => row.key !== key);
    }
    async close() {
      state.closed++;
    }
  }
  return { Queue, state };
}

test("dry-run never writes and closes connections", async () => {
  const { Queue, state } = fixture();
  const result = await migrateSchedulers(Queue, {}, [definition]);
  assert.equal(result[0].applied, false);
  assert.equal(result[0].legacy, 1);
  assert.deepEqual(state.writes, []);
  assert.equal(state.closed, 1);
});

test("apply without the explicit worker-stop acknowledgement is denied", async () => {
  const { Queue, state } = fixture();
  await assert.rejects(
    migrateSchedulers(Queue, {}, [definition], { apply: true }),
    /Stop workers/,
  );
  assert.deepEqual(state.writes, []);
});

test("connected workers and unexpected repeat keys are denied before any writes", async () => {
  for (const options of [{ active: true }, { unexpected: true }]) {
    const { Queue, state } = fixture(options);
    await assert.rejects(
      migrateSchedulers(Queue, {}, [definition], {
        apply: true,
        workersStopped: true,
      }),
      /Workers are still|Unexpected repeat/,
    );
    assert.deepEqual(state.writes, []);
    assert.equal(state.closed, 1);
  }
});

test("verified conversion is idempotent and preserves unrelated repeats", async () => {
  const { Queue, state } = fixture();
  await migrateSchedulers(Queue, {}, [definition], {
    apply: true,
    workersStopped: true,
  });
  const replay = await migrateSchedulers(Queue, {}, [definition], {
    apply: true,
    workersStopped: true,
  });
  assert.equal(replay[0].legacy, 0);
  assert.equal(state.rows.filter((row) => row.key === definition.id).length, 1);
  assert.equal(state.rows.filter((row) => row.key === "unrelated").length, 1);
  assert.equal(
    state.rows.some((row) => row.key === legacyKey),
    false,
  );
});

test("failed target verification retains legacy entries", async () => {
  const { Queue, state } = fixture({ badVerification: true });
  await assert.rejects(
    migrateSchedulers(Queue, {}, [definition], {
      apply: true,
      workersStopped: true,
    }),
    /verification failed/,
  );
  assert.equal(
    state.rows.some((row) => row.key === legacyKey),
    true,
  );
  assert.equal(state.writes.includes("remove"), false);
});

test("BullMQ 6 is rejected for the pre-upgrade conversion", async () => {
  await assert.rejects(
    migrateSchedulers(class {}, {}, [definition]),
    /old BullMQ 5/,
  );
});
