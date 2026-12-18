import {
  ARCHIVE_PAGE_SIZE,
  cipSourceSnapshot,
  startArchiveFixture,
} from "../browser-archive.mjs";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import {
  mkdtemp,
  readFile,
  readdir,
  writeFile,
  chmod,
  rm,
  mkdir,
  lstat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { test } from "node:test";
import {
  prepareResponseFixture,
  RESPONSE_FIXTURE_SHARD_OVERHEADS,
} from "../browser-response-fixture.mjs";
import { fileURLToPath } from "node:url";
import {
  specInventory,
  loadInventory,
  loadTimings,
  shardSpecs,
} from "../../frontend/cypress/spec-inventory.mjs";

const runner = fileURLToPath(
  new URL("../run-browser-tests.mjs", import.meta.url),
);

async function unusedPort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test("Turbopack browser checks opt in to the candidate production build", async () => {
  const { code, calls, output } = await exercise({
    CYPRESS_SPEC: "SEO/publicResponses.cy.ts",
    FRONTEND_SMOKE_BUNDLER: "turbopack",
  });
  assert.equal(code, 0, output);
  assert.match(calls, /^build:turbopack\nstart /);
  assert.match(output, /"bundler":"turbopack"/);
});

test("unknown browser check bundlers fail before launching pnpm", async () => {
  const { code, calls, output } = await exercise({
    FRONTEND_SMOKE_BUNDLER: "turbo",
  });
  assert.notEqual(code, 0);
  assert.equal(calls, "");
  assert.match(output, /FRONTEND_SMOKE_BUNDLER must be webpack or turbopack/);
});

async function exercise(overrides = {}) {
  const dir = await mkdtemp(join(tmpdir(), "browser-runner-"));
  const port = await unusedPort();
  const url = `http://127.0.0.1:${port}`;
  const backend = `http://127.0.0.1:${await unusedPort()}`;
  try {
    await writeFile(
      join(dir, "pnpm"),
      `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.CALL_LOG, args.join(' ') + '\\n');
if (args[0] === 'build' || args[0] === 'build:turbopack') {
  const cache = process.env.CIP1694_CACHE_DIR;
  const snapshot = JSON.parse(fs.readFileSync(require('node:path').join(cache, 'last-good.json')));
  if (!snapshot.markdown.includes('## Abstract') || !snapshot.title || snapshot.commit.length !== 40) process.exit(10);
  fs.writeFileSync(process.env.CACHE_LOG, cache);
}
if (args[0] === 'exec' && args[1] === 'next' && args[2] === 'build') {
  if (process.env.NEXT_PUBLIC_BASE_URL_API !== 'https://response-fixture.invalid' || process.env.CYPRESS_BACKEND_URL !== process.env.NEXT_PUBLIC_BASE_URL_API) process.exit(13);
  fs.writeFileSync(process.env.FIXTURE_LOG, args[3]);
  const route = require('node:path').join(args[3], 'src/app/[locale]/dev/note-responses/page.tsx');
  if (!fs.existsSync(route) || fs.existsSync(route.replace('note-responses', 'ownership'))) process.exit(11);
  process.exit(process.env.FAIL_FIXTURE_BUILD ? 12 : 0);
}
if (args[0] === 'start' || (args[1] === 'next' && args[2] === 'start')) {
  if (process.env.FAIL_START) process.exit(9);
  require('node:http').createServer((req,res) => res.end('ready')).listen(${port}, '127.0.0.1');
} else if (args[0] === 'build' && process.env.FAIL_BUILD) process.exit(8);
else if (args[0] === 'exec') {
  if (args.at(-1) === 'cypress/e2e/Notes/responses.cy.ts' && process.env.CYPRESS_BACKEND_URL !== 'https://response-fixture.invalid') process.exit(14);
  fetch('${url}/en').then(response => {
    if (!response.ok) process.exit(7);
    process.exit(Number(process.env.CYPRESS_EXIT || 0));
  }).catch(() => process.exit(6));
}
`,
    );
    await chmod(join(dir, "pnpm"), 0o700);
    const child = spawn(process.execPath, [runner], {
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        CALL_LOG: join(dir, "calls"),
        CACHE_LOG: join(dir, "cache"),
        FIXTURE_LOG: join(dir, "fixture"),
        CYPRESS_BASE_URL: url,
        CYPRESS_BACKEND_URL: backend,
        NEXT_PUBLIC_BASE_URL_API: backend,
        FRONTEND_SMOKE_BUNDLER: undefined,
        ...overrides,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (data) => {
      output += data;
    });
    child.stderr.on("data", (data) => {
      output += data;
    });
    const [code] = await once(child, "exit");
    await assert.rejects(fetch(url), "server must not survive the runner");
    await assert.rejects(
      fetch(backend),
      "fixture API must not survive the runner",
    );
    const calls = await readFile(join(dir, "calls"), "utf8").catch(() => "");
    const sourceCache = await readFile(join(dir, "cache"), "utf8").catch(
      () => "",
    );
    if (sourceCache)
      await assert.rejects(
        readFile(join(sourceCache, "last-good.json")),
        "source cache must be removed",
      );
    const fixtureRoot = await readFile(join(dir, "fixture"), "utf8").catch(
      () => "",
    );
    if (fixtureRoot)
      await assert.rejects(
        readFile(join(fixtureRoot, "package.json")),
        "fixture copy must be removed",
      );
    return { code, calls, output };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("build, await production server, run Chrome and stop the server", async () => {
  const result = await exercise();
  assert.equal(result.code, 0, result.output);
  const calls = result.calls.trim().split("\n");
  assert.equal(calls[0], "build");
  assert.match(calls[1], /^start --hostname 127.0.0.1 --port \d+$/);
  assert.match(calls[2], /^exec cypress run --browser chrome --spec /);
  assert.ok(calls[2].includes("cypress/e2e/DevPages/devComponents.cy.ts"));
  assert.ok(!calls[2].includes("cypress/e2e/Notes/responses.cy.ts"));
  assert.match(
    calls[3],
    /^exec next build \/.*response-browser-\S+ --webpack$/,
  );
  assert.match(
    calls[4],
    /^exec next start \/.*response-browser-\S+ --hostname 127.0.0.1 --port \d+$/,
  );
  assert.equal(
    calls[5],
    "exec cypress run --browser chrome --spec cypress/e2e/Notes/responses.cy.ts",
  );
  assert.equal(calls.length, 6);
  const executed = calls
    .filter((call) => call.startsWith("exec cypress "))
    .flatMap((call) => call.split(" --spec ")[1].split(","));
  const frontendRoot = fileURLToPath(
    new URL("../../frontend/", import.meta.url),
  );
  assert.deepEqual(
    executed.sort(),
    loadInventory(frontendRoot)
      .active.map((spec) => `cypress/e2e/${spec}`)
      .sort(),
  );
  assert.match(result.output, /Browser build \+ suite: [\d.]+s/);
});

test("a parallel CI job runs only its shard of the specs", async () => {
  const result = await exercise({ CI_NODE_INDEX: "1", CI_NODE_TOTAL: "4" });
  assert.equal(result.code, 0, result.output);
  const frontendRoot = fileURLToPath(
    new URL("../../frontend/", import.meta.url),
  );
  const selected = shardSpecs(
    loadInventory(frontendRoot).active,
    loadTimings(frontendRoot),
    1,
    4,
    RESPONSE_FIXTURE_SHARD_OVERHEADS,
  );
  const executed = result.calls
    .trim()
    .split("\n")
    .filter((call) => call.startsWith("exec cypress "))
    .flatMap((call) => call.split(" --spec ")[1].split(","));
  assert.deepEqual(
    executed.sort(),
    selected.map((spec) => `cypress/e2e/${spec}`).sort(),
  );
  assert.ok(
    result.calls.includes(
      "exec cypress run --browser chrome --spec cypress/e2e/Notes/responses.cy.ts\n",
    ),
  );
  const expected = selected
    .filter((spec) => spec !== "Notes/responses.cy.ts")
    .map((spec) => `cypress/e2e/${spec}`)
    .join(",");
  assert.ok(
    result.calls.includes(
      `exec cypress run --browser chrome --spec ${expected}\n`,
    ),
    result.calls,
  );
});

test("shards cover every active spec exactly once and stay balanced", () => {
  const frontendRoot = fileURLToPath(
    new URL("../../frontend/", import.meta.url),
  );
  const { active } = loadInventory(frontendRoot);
  const timings = loadTimings(frontendRoot);
  for (const total of [1, 2, 3, 4, 6]) {
    const shards = Array.from({ length: total }, (_, i) =>
      shardSpecs(active, timings, i + 1, total),
    );
    assert.deepEqual(shards.flat().sort(), [...active].sort());
    const loads = shards.map((specs) =>
      specs.reduce((sum, spec) => sum + (timings[spec] ?? 0), 0),
    );
    const heaviest = Math.max(...active.map((spec) => timings[spec] ?? 0));
    assert.ok(
      Math.max(...loads) - Math.min(...loads) <= heaviest,
      JSON.stringify(loads),
    );
  }
  // A spec missing from the timings file still runs somewhere.
  assert.deepEqual(
    [1, 2]
      .flatMap((i) => shardSpecs(["new.cy.ts", "a.cy.ts"], {}, i, 2))
      .sort(),
    ["a.cy.ts", "new.cy.ts"],
  );
  assert.throws(() => shardSpecs(active, timings, 0, 3), /Invalid shard index/);
  assert.throws(() => shardSpecs(active, timings, 4, 3), /Invalid shard index/);
});

test("fixture overhead moves production work off its shard without changing coverage", () => {
  const frontendRoot = fileURLToPath(
    new URL("../../frontend/", import.meta.url),
  );
  const { active } = loadInventory(frontendRoot);
  const timings = loadTimings(frontendRoot);
  const fixture = "Notes/responses.cy.ts";
  const overheads = RESPONSE_FIXTURE_SHARD_OVERHEADS;
  assert.equal(overheads[fixture], 155);
  const split = (extra) =>
    Array.from({ length: 4 }, (_, i) =>
      shardSpecs(active, timings, i + 1, 4, extra),
    );
  const before = split();
  const after = split(overheads);
  const productionLoad = (shards) =>
    shards
      .find((specs) => specs.includes(fixture))
      .reduce((sum, spec) => sum + (spec === fixture ? 0 : timings[spec]), 0);
  assert.ok(productionLoad(after) < productionLoad(before) - 100);
  assert.deepEqual(after.flat().sort(), [...active].sort());
  assert.equal(new Set(after.flat()).size, active.length);
  const loads = after.map((specs) =>
    specs.reduce(
      (sum, spec) => sum + timings[spec] + (overheads[spec] ?? 0),
      0,
    ),
  );
  assert.ok(
    Math.max(...loads) - Math.min(...loads) < 10,
    JSON.stringify(loads),
  );
});

test("optional overhead preserves legacy ordering and the missing-timing fallback", () => {
  const active = ["a.cy.ts", "b.cy.ts", "c.cy.ts", "new.cy.ts"];
  const timings = { "a.cy.ts": 10, "b.cy.ts": 6, "c.cy.ts": 2 };
  for (const extra of [undefined, {}, { "inactive.cy.ts": 1000 }]) {
    assert.deepEqual(shardSpecs(active, timings, 1, 2, extra), [
      "a.cy.ts",
      "c.cy.ts",
    ]);
    assert.deepEqual(shardSpecs(active, timings, 2, 2, extra), [
      "b.cy.ts",
      "new.cy.ts",
    ]);
  }
  assert.deepEqual(shardSpecs(active, timings, 1, 2, { "new.cy.ts": 20 }), [
    "new.cy.ts",
  ]);
});

test("every active spec has a timing used for shard balancing", () => {
  const frontendRoot = fileURLToPath(
    new URL("../../frontend/", import.meta.url),
  );
  const timings = loadTimings(frontendRoot);
  const missing = loadInventory(frontendRoot).active.filter(
    (spec) => typeof timings[spec] !== "number",
  );
  assert.deepEqual(
    missing,
    [],
    "add the new spec to cypress/spec-timings.json",
  );
});

test("an assertion failure remains a job failure and cleans up", async () => {
  const result = await exercise({ CYPRESS_EXIT: "1" });
  assert.equal(result.code, 1);
  assert.match(result.output, /cypress run --browser chrome .*failed/);
});

test("build failure never starts a server or browser", async () => {
  const result = await exercise({ FAIL_BUILD: "1" });
  assert.equal(result.code, 1);
  assert.equal(result.calls, "build\n");
});

test("an exited server fails promptly, rather than waiting forever", async () => {
  const result = await exercise({ FAIL_START: "1" });
  assert.equal(result.code, 1);
  assert.doesNotMatch(result.calls, /exec cypress/);
  assert.match(result.output, /exited before readiness/);
});

test("mismatched public API addresses fail before building", async () => {
  const result = await exercise({
    NEXT_PUBLIC_BASE_URL_API: "http://different.invalid",
  });
  assert.equal(result.code, 1);
  assert.equal(result.calls, "");
  assert.match(result.output, /must equal CYPRESS_BACKEND_URL/);
});

test("every checked-in spec is accounted for and quarantine has restoring tickets", async () => {
  const inventory = loadInventory(
    fileURLToPath(new URL("../../frontend/", import.meta.url)),
  );
  assert.ok(inventory.active.includes("GetDReps/getDReps.cy.ts"));
  const specs = (
    await readdir(new URL("../../frontend/cypress/e2e/", import.meta.url), {
      recursive: true,
    })
  )
    .filter((file) => /\.cy\.[jt]sx?$/.test(file))
    .sort();
  assert.deepEqual(
    [
      ...inventory.active,
      ...inventory.quarantine.map((entry) => entry.spec),
    ].sort(),
    specs,
  );
  assert.ok(inventory.active.length >= 7);
});

test("new specs stay active unless explicitly quarantined with a restoring ticket", async () => {
  const root = await mkdtemp(join(tmpdir(), "browser-inventory-"));
  try {
    await mkdir(join(root, "nested"));
    await writeFile(join(root, "nested/a.cy.ts"), "");
    const entry = {
      spec: "nested/a.cy.ts",
      reason: "Wallet required",
      ticket:
        "https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/287",
    };
    await writeFile(join(root, "nested/new.cy.tsx"), "");
    await writeFile(join(root, "routes.json"), "{}");
    assert.deepEqual(specInventory(root, [entry]), {
      active: ["nested/new.cy.tsx"],
      quarantine: [entry],
    });
    assert.deepEqual(specInventory(root, []).active, [
      "nested/a.cy.ts",
      "nested/new.cy.tsx",
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("quarantine rejects stale, duplicate, unexplained and all-excluded entries", async () => {
  const root = await mkdtemp(join(tmpdir(), "browser-inventory-"));
  try {
    await mkdir(join(root, "nested"));
    await writeFile(join(root, "nested/a.cy.ts"), "");
    await writeFile(join(root, "nested/b.cy.ts"), "");
    const entry = {
      spec: "nested/a.cy.ts",
      reason: "Wallet required",
      ticket:
        "https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/287",
    };
    assert.deepEqual(specInventory(root, []).active, [
      "nested/a.cy.ts",
      "nested/b.cy.ts",
    ]);
    for (const list of [
      [{ ...entry, spec: "missing.cy.ts" }],
      [entry, entry],
      [{ ...entry, reason: "" }],
      [{ ...entry, reason: "   " }],
      [{ ...entry, ticket: "" }],
      [{ ...entry, ticket: "https://example.com/work_items/287" }],
    ]) {
      assert.throws(() => specInventory(root, list), /Invalid or duplicate/);
    }
    assert.throws(
      () => specInventory(root, [entry, { ...entry, spec: "nested/b.cy.ts" }]),
      /No active Cypress specs/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

const feedbackRunner = new URL(
  "../../frontend/scripts/test-feedback-browser.mjs",
  import.meta.url,
);

for (const signal of ["SIGINT", "SIGTERM"]) {
  test(
    `${signal} stops the detached feedback server`,
    { timeout: 15000 },
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "feedback-runner-"));
      let runner;
      let pid;
      try {
        await mkdir(join(dir, "node_modules/next/dist/bin"), {
          recursive: true,
        });
        await mkdir(join(dir, "node_modules/cypress"), { recursive: true });
        await writeFile(
          join(dir, "runner.mjs"),
          await readFile(feedbackRunner),
        );
        await writeFile(
          join(dir, "node_modules/next/dist/bin/next.js"),
          `
const fs = require('node:fs');
const port = Number(process.argv[process.argv.indexOf('--port') + 1]);
require('node:http').createServer((req, res) => res.end('ready')).listen(port, '127.0.0.1', () => {
  fs.writeFileSync(process.env.SERVER_RECORD, JSON.stringify({ pid: process.pid, port }));
});
`,
        );
        await writeFile(
          join(dir, "node_modules/cypress/index.js"),
          `
exports.run = async () => {
  require('node:fs').writeFileSync(process.env.BROWSER_RECORD, 'running');
  await new Promise(() => {});
};
`,
        );
        runner = spawn(process.execPath, [join(dir, "runner.mjs")], {
          env: {
            ...process.env,
            SERVER_RECORD: join(dir, "server.json"),
            BROWSER_RECORD: join(dir, "browser"),
          },
          stdio: "ignore",
        });
        const exited = once(runner, "exit");
        for (let i = 0; i < 100; i++) {
          if (
            (await readFile(join(dir, "browser"), "utf8").catch(() => "")) ===
            "running"
          )
            break;
          await delay(50);
        }
        const record = JSON.parse(
          await readFile(join(dir, "server.json"), "utf8"),
        );
        pid = record.pid;
        assert.equal(await readFile(join(dir, "browser"), "utf8"), "running");
        runner.kill(signal);
        const [code, exitSignal] = await exited;
        assert.ok(code !== 0 || exitSignal, "interrupted run must fail");
        await delay(200);
        await assert.rejects(
          fetch(`http://127.0.0.1:${record.port}`, {
            signal: AbortSignal.timeout(1000),
          }),
          "server must not survive cancellation",
        );
      } finally {
        runner?.kill("SIGKILL");
        if (pid) {
          try {
            process.kill(-pid, "SIGKILL");
          } catch {}
        }
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
}

test("an explicit local Chrome path reaches Cypress without changing CI defaults", async () => {
  const result = await exercise({ CYPRESS_BROWSER: "/test/chrome" });
  assert.equal(result.code, 0, result.output);
  assert.match(result.calls, /exec cypress run --browser \/test\/chrome/);
});

test("serves pinned, paginated archive data and rejects unexpected requests", async () => {
  const fixture = await startArchiveFixture("http://127.0.0.1:0");
  try {
    const first = await fetch(`${fixture.origin}/cip1694/history?page=1`).then(
      (r) => r.json(),
    );
    const second = await fetch(`${fixture.origin}/cip1694/history?page=2`).then(
      (r) => r.json(),
    );
    assert.equal(first.total, 753);
    assert.equal(first.pageSize, ARCHIVE_PAGE_SIZE);
    assert.equal(first.comments.length, 20);
    assert.equal(second.page, 2);
    assert.equal(second.comments.length, 20);
    assert.notEqual(first.comments[0].id, second.comments[0].id);
    assert.equal(
      (await fetch(`${fixture.origin}/cip1694/history?page=0`)).status,
      400,
    );
    assert.equal(
      (await fetch(`${fixture.origin}/cip1694/history?page=1e2`)).status,
      400,
    );
    assert.equal(
      (await fetch(`${fixture.origin}/cip1694/history?page=1&page=2`)).status,
      400,
    );
    assert.equal((await fetch(`${fixture.origin}/dreps`)).status, 404);
    assert.equal(
      (await fetch(`${fixture.origin}/cip1694/history`, { method: "POST" }))
        .status,
      404,
    );
  } finally {
    await fixture.close();
  }
  await assert.rejects(fetch(fixture.origin));
});

test("every shard serves the #420 action card records and the #383 proposal detail", async () => {
  const cards = JSON.parse(
    await readFile(
      new URL(
        "../../frontend/cypress/fixtures/governance-action-cards.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const fixture = await startArchiveFixture("http://127.0.0.1:0");
  try {
    for (const { record } of cards.cases) {
      const response = await fetch(
        `${fixture.origin}/governance-actions/${record.id}`,
      );
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), record);
    }
    assert.equal(
      (await fetch(`${fixture.origin}/actions-proposals/20`)).status,
      200,
    );
  } finally {
    await fixture.close();
  }
});

test("never binds an external or ambiguous API origin", async () => {
  for (const origin of [
    "https://example.com",
    "http://0.0.0.0:8000",
    "http://127.0.0.1:8000/path",
    "http://user@127.0.0.1:8000",
  ]) {
    await assert.rejects(startArchiveFixture(origin), /loopback/);
  }
});

test("refuses an occupied fixture port without stopping the original server", async () => {
  const fixture = await startArchiveFixture("http://127.0.0.1:0");
  try {
    await assert.rejects(startArchiveFixture(fixture.origin), /EADDRINUSE/);
    assert.equal(
      (await fetch(`${fixture.origin}/cip1694/history`)).status,
      200,
    );
  } finally {
    await fixture.close();
  }
});

test("matches the backend archive page size", async () => {
  const controller = await readFile(
    new URL(
      "../../backend/src/cip-history/history.controller.ts",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(controller, new RegExp(`PAGE_SIZE = ${ARCHIVE_PAGE_SIZE};`));
});

test("builds the reader cache from fixture front matter", () => {
  const snapshot = cipSourceSnapshot(
    "---\nTitle: On-chain governance\nStatus: Active\nCreated: 2022-11-18\n---\n## Abstract\n\nText.\n",
    new Date("2026-11-27T12:00:00Z"),
  );
  assert.equal(snapshot.title, "On-chain governance");
  assert.equal(snapshot.status, "Active");
  assert.equal(snapshot.created, "2022-11-18");
  assert.equal(snapshot.fetchedAt, "2026-11-27T12:00:00.000Z");
  assert.match(snapshot.markdown, /^## Abstract[\s\S]*long-code-/);
});

test("names the fixture problem instead of failing on a null match", () => {
  assert.throws(() => cipSourceSnapshot("## Abstract\n"), /front matter/);
  assert.throws(
    () => cipSourceSnapshot("---\nTitle: CIP\nStatus: Active\n---\nBody\n"),
    /missing Created/,
  );
});

test("profile fixture seeds server-side status without affecting other identities", async () => {
  const fixture = await startArchiveFixture(
    `http://127.0.0.1:${await unusedPort()}`,
  );
  try {
    const profile = `${fixture.origin}/dreps/drep1example/voter`;
    assert.equal((await fetch(profile)).status, 200);
    const seed = (body) =>
      fetch(`${fixture.origin}/__profile-fixture`, {
        method: "POST",
        body: JSON.stringify(body),
      });
    assert.equal((await seed({ id: "drep1example", status: 404 })).status, 204);
    assert.equal((await fetch(profile)).status, 404);
    assert.equal(
      (await fetch(`${fixture.origin}/dreps/another/voter`)).status,
      200,
    );
    assert.equal((await seed({ id: "drep1example", status: 503 })).status, 204);
    assert.equal((await fetch(profile)).status, 503);
    assert.equal((await seed({ id: "bad", status: 201 })).status, 400);
    assert.equal(
      (await fetch(`${fixture.origin}/dreps/%ZZ/voter`)).status,
      400,
    );
  } finally {
    await fixture.close();
  }
});

test("focused SEO selection uses the same production runner", async () => {
  const result = await exercise({ CYPRESS_SPEC: "SEO/publicResponses.cy.ts" });
  assert.equal(result.code, 0, result.output);
  assert.match(
    result.calls,
    /exec cypress run --browser chrome --spec cypress\/e2e\/SEO\/publicResponses.cy.ts\n/,
  );
  assert.match(result.output, /"buildSha":"[0-9a-f]{40}"/);
  assert.match(result.output, /"deploymentSha":null/);
});

test("CI commit SHA is the build provenance without depending on git", async () => {
  const sha = "c".repeat(40);
  const result = await exercise({ CI_COMMIT_SHA: sha });
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, new RegExp(`"buildSha":"${sha}"`));
});

test("unknown focused spec is rejected before building", async () => {
  const result = await exercise({ CYPRESS_SPEC: "missing.cy.ts" });
  assert.notEqual(result.code, 0, result.output);
  assert.equal(result.calls, "");
});

test("public SEO fixture provides anonymous directory and published profile source", async () => {
  const port = await unusedPort();
  const origin = `http://127.0.0.1:${port}`;
  const fixture = await startArchiveFixture(origin);
  try {
    await fetch(`${origin}/__public-seo-fixture`, {
      method: "POST",
      body: JSON.stringify({ enabled: true }),
    });
    const directory = await (await fetch(`${origin}/dreps?page=2`)).json();
    assert.equal(directory.currentPage, 2);
    assert.match(directory.data[0].given_name, /page 2/);
    const record = JSON.parse(
      await readFile(
        new URL(
          "../../frontend/cypress/fixtures/publicSeo.json",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    assert.deepEqual(
      await (await fetch(`${origin}/dreps/${record.lookupId}/voter`)).json(),
      record.profile,
    );
    await fetch(`${origin}/__public-seo-fixture`, {
      method: "POST",
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal((await fetch(`${origin}/dreps`)).status, 404);
    const restored = await (
      await fetch(`${origin}/dreps/${record.lookupId}/voter`)
    ).json();
    assert.equal(restored.metadata, null);
  } finally {
    await fixture.close();
  }
});

test("governance action list fixture filters, pages by ten and serves listed records", async () => {
  const data = JSON.parse(
    await readFile(
      new URL(
        "../../frontend/cypress/fixtures/governance-action-list.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const fixture = await startArchiveFixture("http://127.0.0.1:0");
  try {
    const first = await (
      await fetch(`${fixture.origin}/governance-actions`)
    ).json();
    assert.equal(first.data.length, Math.min(10, data.data.length));
    assert.equal(first.totalItems, data.data.length);
    assert.equal(first.totalPages, Math.ceil(data.data.length / 10));
    const [row] = data.data;
    const typed = await (
      await fetch(`${fixture.origin}/governance-actions?type=${row.type}`)
    ).json();
    assert.ok(typed.data.length > 0);
    assert.ok(typed.data.every((item) => item.type === row.type));
    const searched = await (
      await fetch(
        `${fixture.origin}/governance-actions?q=${row.txHash.slice(0, 12)}`,
      )
    ).json();
    assert.ok(searched.data.some((item) => item.id === row.id));
    // Rows other than the shared route record borrow it with their own facts.
    const listed = data.data[1];
    const record = await fetch(
      `${fixture.origin}/governance-actions/${listed.id}`,
    );
    assert.equal(record.status, 200);
    assert.equal((await record.json()).title, listed.title);
  } finally {
    await fixture.close();
  }
});

test("governance action fixture distinguishes known records, missing IDs and service outages", async () => {
  const data = JSON.parse(
    await readFile(
      new URL(
        "../../frontend/cypress/fixtures/governance-action-route.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const fixture = await startArchiveFixture("http://127.0.0.1:0");
  try {
    const known = await fetch(
      `${fixture.origin}/governance-actions/${data.record.id}`,
    );
    assert.equal(known.status, 200);
    assert.deepEqual(await known.json(), data.record);
    for (const [id, status] of [
      [data.unknownId, 404],
      [data.unavailableId, 503],
    ]) {
      const response = await fetch(
        `${fixture.origin}/governance-actions/${id}`,
      );
      assert.equal(response.status, status);
      await response.body?.cancel();
    }
  } finally {
    await fixture.close();
  }
});

test("serves the proposals list frame only while a spec enables it, and a retryable proposal failure", async () => {
  const fixture = await startArchiveFixture("http://127.0.0.1:0");
  const toggle = (enabled) =>
    fetch(`${fixture.origin}/__proposal-frame-fixture`, {
      method: "POST",
      body: JSON.stringify({ enabled }),
    });
  try {
    assert.equal((await fetch(`${fixture.origin}/funding-groups`)).status, 404);
    assert.equal((await toggle("yes")).status, 400);
    assert.equal((await toggle(true)).status, 204);
    const groups = await (
      await fetch(`${fixture.origin}/funding-groups`)
    ).json();
    assert.deepEqual(
      groups.map((group) => group.slug),
      ["intersect", "amaru", "cardano-builder-dao", "alphagrowth"],
    );
    const list = await (
      await fetch(
        `${fixture.origin}/actions-proposals?group=pragma&cycle=nope&unknown-filter=x`,
      )
    ).json();
    assert.equal(list.group, "intersect");
    assert.deepEqual(list.corrections, { group: "pragma", cycle: "nope" });
    assert.deepEqual(list.droppedFilters, ["unknown-filter"]);
    assert.equal(
      (await fetch(`${fixture.origin}/funding-groups/intersect/cycles/nope`))
        .status,
      404,
    );
    // A malformed escape is a missing record, not a crash of the shard's fixture.
    assert.equal(
      (await fetch(`${fixture.origin}/funding-groups/%E0/cycles/%E0`)).status,
      404,
    );
    assert.equal(
      (
        await fetch(
          `${fixture.origin}/funding-groups/intersect/cycles/${list.cycle}/summary`,
        )
      ).status,
      404,
    );
    assert.equal((await toggle(false)).status, 204);
    assert.equal(
      (await fetch(`${fixture.origin}/actions-proposals`)).status,
      404,
    );
    assert.equal(
      (await fetch(`${fixture.origin}/actions-proposals/503`)).status,
      503,
    );
    assert.equal(
      (await fetch(`${fixture.origin}/actions-proposals/records/503`)).status,
      503,
    );
  } finally {
    await fixture.close();
  }
});

test("every shard serves the #385 mechanism and result-state fixture routes", async () => {
  const fixture = await startArchiveFixture("http://127.0.0.1:0");
  try {
    for (const [id, kind] of [
      ["201", "drep-poll"],
      ["206", "dao-member-vote"],
      ["207", "committee"],
      ["208", "operating-group"],
    ]) {
      const response = await fetch(`${fixture.origin}/actions-proposals/${id}`);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).record.group.mechanism.kind, kind);
    }
    for (const [id, state] of [
      ["201", "live"],
      ["202", "final"],
      ["203", "pending"],
    ]) {
      const result = await (
        await fetch(`${fixture.origin}/actions-proposals/${id}/poll/tally`)
      ).json();
      assert.equal(result.state, state);
      assert.equal(result.proposalId, id);
    }
    assert.equal(
      (await fetch(`${fixture.origin}/actions-proposals/204/poll/tally`))
        .status,
      503,
    );
    assert.equal(
      (await fetch(`${fixture.origin}/actions-proposals/205/poll/tally`))
        .status,
      404,
    );
    const historic = await (
      await fetch(`${fixture.origin}/actions-proposals/209`)
    ).json();
    assert.equal(historic.record.upstreamPoll.state, "historical-final");
  } finally {
    await fixture.close();
  }
});

test("normal browser-CI API supports Pulse locale fixtures, reset, filters, members and figure errors", async () => {
  const server = await startArchiveFixture("http://127.0.0.1:0");
  const read = async (path) => {
    const response = await fetch(server.origin + path);
    return { status: response.status, body: await response.json() };
  };
  const control = (state) =>
    fetch(server.origin + "/__pulse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state),
    });
  try {
    await control({ reset: true });
    let page = await read("/misc/activity");
    assert.equal(page.status, 200);
    assert.equal(page.body.items[0].kind, "note");
    page = await read("/misc/activity?type=info_action");
    assert.equal(page.body.items[0].kind, "vote");
    assert.equal(page.body.items[0].action.title, "Improve the constitution");
    await control({ groupCount: 14, figuresError: true });
    page = await read("/misc/activity");
    assert.equal(page.body.items[0].count, 14);
    const members = await read("/misc/activity/groups/2026-07-07");
    assert.equal(members.body.items.length, 10);
    assert.equal(members.body.nextCursor, "10");
    assert.equal((await read("/misc/activity/figures")).status, 503);
    await control({ reset: true });
    assert.equal((await read("/misc/activity/figures")).status, 200);
    assert.equal((await read("/misc/activity")).body.items[0].kind, "note");
    assert.equal((await read("/cip1694/history?page=1")).status, 200);
  } finally {
    await server.close();
  }
});

test("shared Pulse control rejects malformed and oversized bodies without stopping the fixture", async () => {
  const server = await startArchiveFixture("http://127.0.0.1:0");
  const post = (body) =>
    fetch(server.origin + "/__pulse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
  try {
    assert.equal((await post("{not json")).status, 400);
    assert.equal((await post("[]")).status, 400);
    assert.equal(
      (await post(JSON.stringify({ pad: "x".repeat(5000) }))).status,
      413,
    );
    assert.equal((await post(JSON.stringify({ reset: true }))).status, 200);
    assert.equal((await fetch(server.origin + "/misc/activity")).status, 200);
  } finally {
    await server.close();
  }
});

test("Groups directory fixture is opt-in and resets without changing other specs", async () => {
  const server = await startArchiveFixture("http://127.0.0.1:0");
  const control = (body) =>
    fetch(server.origin + "/__mbo-directory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
  try {
    assert.equal((await fetch(server.origin + "/funding-groups")).status, 404);
    assert.equal((await control("{bad")).status, 400);
    assert.equal(
      (await control(JSON.stringify({ enabled: true }))).status,
      204,
    );
    const response = await fetch(server.origin + "/funding-groups");
    const directory = await response.json();
    assert.equal(directory.total, directory.entries.length);
    assert.equal(directory.count, 6);
    const pragma = directory.entries.find((group) => group.slug === "pragma");
    assert.equal(pragma.fundingSummary.state, "not-applicable");
    assert.equal(
      JSON.stringify(pragma.fundingSummary).includes('"value"'),
      false,
    );
    // The group page's own record (#531) follows the same opt-in switch.
    const amaru = await (
      await fetch(server.origin + "/funding-groups/amaru")
    ).json();
    assert.equal(amaru.identity.variant, "standalone");
    assert.deepEqual(
      amaru.relationships.map((relation) => relation.groupSlug),
      ["pragma"],
    );
    assert.deepEqual(amaru.ownWork.records, []);
    assert.equal(
      (await fetch(server.origin + "/funding-groups/txpipe")).status,
      404,
    );
    assert.equal(
      (await control(JSON.stringify({ enabled: true, mode: "made-up" })))
        .status,
      400,
    );
    assert.equal(
      (await control(JSON.stringify({ enabled: true, mode: "error" }))).status,
      204,
    );
    assert.equal((await fetch(server.origin + "/funding-groups")).status, 503);
    assert.equal(
      (await control(JSON.stringify({ enabled: true, mode: "partial" })))
        .status,
      204,
    );
    const partial = await (
      await fetch(server.origin + "/funding-groups")
    ).json();
    const failed = partial.entries.filter(
      (group) => group.fundingSummary.retryable,
    );
    assert.deepEqual(
      failed.map((group) => group.slug),
      ["intersect"],
    );
    assert.equal(failed[0].fundingSummary.state, "unavailable");
    assert.equal(failed[0].fundingSummary.historical, null);
    assert.equal(
      (await control(JSON.stringify({ enabled: false }))).status,
      204,
    );
    assert.equal((await fetch(server.origin + "/funding-groups")).status, 404);
    assert.equal(
      (await fetch(server.origin + "/funding-groups/amaru")).status,
      404,
    );
    // Re-enabling without a mode starts from the normal catalogue again.
    assert.equal(
      (await control(JSON.stringify({ enabled: true }))).status,
      204,
    );
    const normal = await (
      await fetch(server.origin + "/funding-groups")
    ).json();
    assert.equal(
      normal.entries.some((group) => group.fundingSummary.retryable),
      false,
    );
    assert.equal(
      (await control(JSON.stringify({ enabled: false }))).status,
      204,
    );
    assert.equal(
      (await fetch(server.origin + "/cip1694/history?page=1")).status,
      200,
    );
  } finally {
    await server.close();
  }
});

test("action list fixture controls SSR empty, stale, outage and delayed pagination states", async () => {
  const fixture = await startArchiveFixture("http://127.0.0.1:0");
  const configure = (body) =>
    fetch(`${fixture.origin}/__action-list-fixture`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const list = (query = "") =>
    fetch(`${fixture.origin}/governance-actions${query}`);
  try {
    assert.equal((await configure({ empty: true })).status, 204);
    const empty = await (await list()).json();
    assert.deepEqual(empty.data, []);
    assert.equal(empty.totalItems, 0);
    assert.equal(empty.totalPages, 0);
    await configure({ stale: true });
    const stale = await (await list()).json();
    assert.equal(stale.stale, true);
    assert.equal(stale.epoch, 668);
    assert.equal(stale.data.length, 10);
    await configure({ status: 503 });
    assert.equal((await list()).status, 503);
    // Unrelated archive endpoints remain available during an action-list outage.
    assert.equal(
      (await fetch(`${fixture.origin}/cip1694/history`)).status,
      200,
    );
    await configure({ delay: 100 });
    const started = Date.now();
    const second = await (await list("?page=2")).json();
    assert.ok(Date.now() - started >= 90);
    assert.equal(second.currentPage, 2);
    assert.equal(second.data.length, 10);
    assert.notEqual(second.data[0].id, stale.data[0].id);
    assert.equal(second.stale, false);
    assert.equal(second.epoch, 670);
    await configure({});
    assert.equal((await (await list("?q=unmatched")).json()).totalItems, 0);
    assert.equal((await configure({ status: 999 })).status, 400);
    assert.equal((await configure({ delay: -1 })).status, 400);
  } finally {
    await fixture.close();
  }
});

test("entity edit fixture isolates drafts and publishes only approved changes", async () => {
  const fixture = await startArchiveFixture("http://127.0.0.1:0");
  const request = (path, method = "GET", body) =>
    fetch(fixture.origin + path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  const control = "/__entity-edit-fixture";
  const entity = "/entities/kijani-labs";
  try {
    assert.equal((await request(entity + "/details")).status, 404);
    assert.equal(
      (await request(control, "POST", { enabled: true })).status,
      204,
    );
    assert.equal(
      (await (await request(entity + "/me")).json()).state,
      "manager",
    );
    assert.equal(
      (
        await request(entity + "/details", "PATCH", {
          name: "Kijani Labs Ltd",
          description: "Updated immediately",
        })
      ).status,
      200,
    );
    const queue = await (await request("/entity-review/details")).json();
    assert.equal(queue.totalChanges, 1);
    assert.deepEqual(await (await request("/entity-review/queues")).json(), {
      claims: 0,
      disputes: 0,
      changes: 1,
      plutus: 0,
      ties: 0,
      total: 1,
    });
    const pending = await (await request(entity)).json();
    assert.equal(pending.identity.name.value, "Kijani Labs");
    assert.equal(pending.identity.description.value, "Updated immediately");
    const changes = [{ id: queue.data[0].changes[0].id, decision: "approve" }];
    assert.equal(
      (
        await request(
          "/entity-review/details/entities/ent_kijani/decisions",
          "POST",
          { changes },
        )
      ).status,
      200,
    );
    assert.equal(
      (await (await request(entity)).json()).identity.name.value,
      "Kijani Labs Ltd",
    );
    assert.equal(
      (await request(control, "POST", { enabled: false })).status,
      204,
    );
    assert.equal((await request(entity + "/details")).status, 404);
    assert.equal(
      (await (await request(entity)).json()).identity.name.value,
      "Kijani Labs",
    );
  } finally {
    await fixture.close();
  }
});

test("the response fixture runs from an isolated production copy", async () => {
  const result = await exercise({ CYPRESS_SPEC: "Notes/responses.cy.ts" });
  assert.equal(result.code, 0, result.output);
  assert.match(
    result.calls,
    /^build\nexec next build \/.*response-browser-\S+ --webpack\nexec next start \/.*response-browser-\S+ --hostname 127.0.0.1 --port \d+\nexec cypress run --browser chrome --spec cypress\/e2e\/Notes\/responses.cy.ts\n$/,
  );
});

test("a response-fixture assertion failure fails the job", async () => {
  const result = await exercise({
    CYPRESS_SPEC: "Notes/responses.cy.ts",
    CYPRESS_EXIT: "1",
  });
  assert.equal(result.code, 1);
  assert.match(result.output, /cypress run --browser chrome .*failed/);
});

test("a fixture build failure never runs its server or browser and cleans the copy", async () => {
  const result = await exercise({
    CYPRESS_SPEC: "Notes/responses.cy.ts",
    FAIL_FIXTURE_BUILD: "1",
  });
  assert.equal(result.code, 1);
  assert.match(
    result.calls,
    /^build\nexec next build \/.*response-browser-\S+ --webpack\n$/,
  );
});

test("only the disposable response route is promoted, with dependencies shared and build output excluded", async () => {
  const source = await mkdtemp(join(tmpdir(), "fixture-source-"));
  const original = join(source, "frontend");
  await mkdir(original);
  await mkdir(join(source, "backend"));
  await writeFile(join(source, "backend/contract.ts"), "shared contract");
  let copy;
  try {
    for (const route of ["note-responses", "ownership"]) {
      const directory = join(original, "src/app/[locale]/dev", route);
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, "page.dev.tsx"), route);
    }
    await writeFile(
      join(original, "next.config.js"),
      "production extensions unchanged",
    );
    await mkdir(join(original, "node_modules"));
    await mkdir(join(original, ".next"));
    await writeFile(join(original, ".next/stale"), "must not copy");
    copy = await prepareResponseFixture(original);
    assert.equal(
      await readFile(
        join(copy, "src/app/[locale]/dev/note-responses/page.tsx"),
        "utf8",
      ),
      "note-responses",
    );
    assert.equal(
      await readFile(
        join(original, "src/app/[locale]/dev/note-responses/page.dev.tsx"),
        "utf8",
      ),
      "note-responses",
    );
    await assert.rejects(
      readFile(join(original, "src/app/[locale]/dev/note-responses/page.tsx")),
    );
    await assert.rejects(
      readFile(join(copy, "src/app/[locale]/dev/ownership/page.tsx")),
    );
    assert.equal(
      await readFile(
        join(copy, "src/app/[locale]/dev/ownership/page.dev.tsx"),
        "utf8",
      ),
      "ownership",
    );
    assert.equal(
      await readFile(join(copy, "next.config.js"), "utf8"),
      "production extensions unchanged",
    );
    assert.equal(
      (await lstat(join(copy, "node_modules"))).isSymbolicLink(),
      true,
    );
    assert.equal(
      await readFile(join(dirname(copy), "backend/contract.ts"), "utf8"),
      "shared contract",
    );
    await assert.rejects(lstat(join(copy, ".next")));
  } finally {
    if (copy) await rm(dirname(copy), { recursive: true, force: true });
    await rm(source, { recursive: true, force: true });
  }
});
