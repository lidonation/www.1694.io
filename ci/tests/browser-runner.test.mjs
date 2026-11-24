import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import {
  mkdtemp,
  readFile,
  writeFile,
  chmod,
  rm,
  mkdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  specInventory,
  loadInventory,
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

async function exercise(overrides = {}) {
  const dir = await mkdtemp(join(tmpdir(), "browser-runner-"));
  const port = await unusedPort();
  const url = `http://127.0.0.1:${port}`;
  try {
    await writeFile(
      join(dir, "pnpm"),
      `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.CALL_LOG, args.join(' ') + '\\n');
if (args[0] === 'start') {
  if (process.env.FAIL_START) process.exit(9);
  require('node:http').createServer((req,res) => res.end('ready')).listen(${port}, '127.0.0.1');
} else if (args[0] === 'build' && process.env.FAIL_BUILD) process.exit(8);
else if (args[0] === 'exec') {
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
        CYPRESS_BASE_URL: url,
        CYPRESS_BACKEND_URL: "http://127.0.0.1:8000",
        NEXT_PUBLIC_BASE_URL_API: "http://127.0.0.1:8000",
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
    const calls = await readFile(join(dir, "calls"), "utf8").catch(() => "");
    return { code, calls, output };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("build, await production server, run Chrome and stop the server", async () => {
  const result = await exercise();
  assert.equal(result.code, 0, result.output);
  assert.match(
    result.calls,
    /^build\nstart --hostname 127.0.0.1 --port \d+\nexec cypress run --browser chrome\n$/,
  );
  assert.match(result.output, /Browser build \+ suite: [\d.]+s/);
});

test("an assertion failure remains a job failure and cleans up", async () => {
  const result = await exercise({ CYPRESS_EXIT: "1" });
  assert.equal(result.code, 1);
  assert.match(result.output, /cypress run --browser chrome failed/);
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

test("every checked-in spec is accounted for and quarantine has restoring tickets", () => {
  const inventory = loadInventory(
    fileURLToPath(new URL("../../frontend/", import.meta.url)),
  );
  assert.ok(inventory.active.includes("GetDReps/drepNavList.cy.ts"));
  assert.equal(inventory.quarantine.length, 3);
  assert.ok(inventory.active.length >= 7);
});

test("quarantine rejects stale, duplicate, unexplained and all-excluded entries", async () => {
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
    assert.deepEqual(specInventory(root, []).active, ["nested/a.cy.ts"]);
    for (const list of [
      [{ ...entry, spec: "missing.cy.ts" }],
      [entry, entry],
      [{ ...entry, reason: "" }],
      [{ ...entry, ticket: "" }],
      [entry],
    ]) {
      assert.throws(() => specInventory(root, list));
    }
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
