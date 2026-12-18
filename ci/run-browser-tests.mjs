import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { cipSourceSnapshot, startArchiveFixture } from "./browser-archive.mjs";
import {
  prepareResponseFixture,
  RESPONSE_FIXTURE_SHARD_OVERHEADS,
} from "./browser-response-fixture.mjs";
import {
  loadInventory,
  loadTimings,
  shardSpecs,
} from "../frontend/cypress/spec-inventory.mjs";

const frontend = fileURLToPath(new URL("../frontend/", import.meta.url));
const started = Date.now();
const env = {
  NEXT_TELEMETRY_DISABLED: "1",
  NODE_OPTIONS: "--max-old-space-size=6144",
  NEXT_PUBLIC_SPROUT_ENVIRONMENT_ID: "browser-tests",
  NEXT_PUBLIC_FATHOM_ENVIRONMENT_ID: "browser-tests",
  NEXT_PUBLIC_NETWORK_ID: "0",
  NEXT_PUBLIC_NETWORK_MODE: "testnet",
  NEXT_PUBLIC_IPFS_GATEWAY: "https://ipfs.io",
  NEXT_PUBLIC_PDF_BASE_URL: "https://pdf.example.invalid",
  NEXT_PUBLIC_BASE_URL_GOVTOOL_API: "https://be.preview.gov.tools",
  ...process.env,
};
env.CYPRESS_BASE_URL ||= "http://127.0.0.1:3000";
env.CYPRESS_BACKEND_URL ||= "http://127.0.0.1:8000";
env.NEXT_PUBLIC_BASE_URL_API ||= env.CYPRESS_BACKEND_URL;

let archiveFixture;
let sourceCache;
let responseFixture;
let server;
let current;
const signals = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => signals.abort(new Error(`Received ${signal}`)));
}

function launch(args, childEnv = env) {
  const child = spawn("pnpm", args, {
    cwd: frontend,
    env: childEnv,
    stdio: "inherit",
    detached: true,
  });
  // A handled error is still propagated by the exit promise, without an
  // unhandled EventEmitter error if the executable cannot be started.
  child.on("error", () => {});
  return child;
}

async function stop(child) {
  if (!child?.pid) return;
  const exited = once(child, "exit").catch(() => {});
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    return;
  }
  await Promise.race([exited, delay(3000)]);
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    /* already stopped */
  }
}

async function command(args, childEnv = env) {
  current = launch(args, childEnv);
  try {
    const [code, signal] = await once(current, "exit", {
      signal: signals.signal,
    });
    if (code !== 0)
      throw new Error(`pnpm ${args.join(" ")} failed (${signal || code})`);
  } finally {
    await stop(current);
    current = undefined;
  }
}

try {
  const bundler = env.FRONTEND_SMOKE_BUNDLER ?? "webpack";
  if (bundler !== "webpack" && bundler !== "turbopack")
    throw new Error("FRONTEND_SMOKE_BUNDLER must be webpack or turbopack");
  const inventory = loadInventory(frontend);
  if (env.CYPRESS_SPEC && !inventory.active.includes(env.CYPRESS_SPEC))
    throw new Error(
      "CYPRESS_SPEC must name one active spec relative to cypress/e2e",
    );
  if (env.CYPRESS_SPEC && Number(env.CI_NODE_TOTAL || 1) > 1)
    throw new Error("Focused selection cannot be combined with CI sharding");
  // Provenance is informational: a missing git binary or an unreadable
  // checkout must not abort the browser job. CI caches live untracked under
  // frontend/ and are not source changes.
  const git = (args) => {
    try {
      return execFileSync("git", args, {
        cwd: frontend,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    } catch {
      return null;
    }
  };
  const buildSha = env.CI_COMMIT_SHA || git(["rev-parse", "HEAD"]);
  const status = git([
    "status",
    "--porcelain",
    "--",
    ".",
    ":(exclude).pnpm-store",
    ":(exclude)cache",
  ]);
  const sourceDirty = status === null ? null : !!status;
  console.log(
    JSON.stringify({
      sourceDirty,
      evidence: "local-production-build",
      bundler,
      buildSha,
      deploymentSha: null,
      deploymentJob: null,
    }),
  );
  if (env.NEXT_PUBLIC_BASE_URL_API !== env.CYPRESS_BACKEND_URL) {
    throw new Error("NEXT_PUBLIC_BASE_URL_API must equal CYPRESS_BACKEND_URL");
  }
  const url = new URL(env.CYPRESS_BASE_URL);
  if (
    url.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    url.pathname !== "/"
  ) {
    throw new Error("CYPRESS_BASE_URL must be an HTTP loopback origin");
  }
  env.PORT = url.port || "80";
  // Never accidentally test an unrelated server already occupying the port.
  const { createServer } = await import("node:net");
  const probe = createServer();
  probe.listen(Number(url.port || 80), url.hostname);
  await once(probe, "listening");
  await new Promise((resolve) => probe.close(resolve));
  // A full pinned document keeps SSR independent of GitHub availability.
  sourceCache = await mkdtemp(join(tmpdir(), "cip-browser-"));
  env.CIP1694_CACHE_DIR = sourceCache;
  const source = await readFile(
    join(frontend, "src/tests/fixtures/cip1694.md"),
    "utf8",
  );
  await writeFile(
    join(sourceCache, "last-good.json"),
    JSON.stringify(cipSourceSnapshot(source)),
  );
  archiveFixture = await startArchiveFixture(env.CYPRESS_BACKEND_URL);
  env.CYPRESS_NOTES_LOCALE_PUBLIC_SEED = "1";
  await command([bundler === "turbopack" ? "build:turbopack" : "build"]);
  // Keep the inventory and sharding identical across server modes. The response
  // component fixture is intentionally excluded from production by *.dev.tsx.
  const total = Number(env.CI_NODE_TOTAL || 1);
  const selected = env.CYPRESS_SPEC
    ? [env.CYPRESS_SPEC]
    : total > 1
      ? shardSpecs(
          inventory.active,
          loadTimings(frontend),
          Number(env.CI_NODE_INDEX),
          total,
          RESPONSE_FIXTURE_SHARD_OVERHEADS,
        )
      : inventory.active;
  const fixtures = selected.filter((spec) => spec === "Notes/responses.cy.ts");
  const production = selected.filter((spec) => !fixtures.includes(spec));
  console.log(
    `Browser shard ${env.CI_NODE_INDEX || 1}/${total}: ${selected.join(", ")}`,
  );
  for (const [mode, specs, readyPath] of [
    ["start", production, "/en"],
    ["fixture", fixtures, "/en/dev/note-responses"],
  ]) {
    if (!specs.length) continue;
    let serverRoot = frontend;
    // Image receipts are HTTPS-only. This origin is wholly mocked by the same
    // strict Cypress support, never served by the loopback production fixture.
    const browserEnv =
      mode === "fixture"
        ? {
            ...env,
            NEXT_PUBLIC_BASE_URL_API: "https://response-fixture.invalid",
            CYPRESS_BACKEND_URL: "https://response-fixture.invalid",
          }
        : env;
    if (mode === "fixture") {
      console.log(
        JSON.stringify({
          evidence: "isolated-response-fixture-build",
          buildSha,
          sourceDirty,
          productionRouteExcluded: true,
        }),
      );
      responseFixture = await prepareResponseFixture(frontend);
      serverRoot = responseFixture;
      await command(
        ["exec", "next", "build", serverRoot, "--webpack"],
        browserEnv,
      );
    }
    server = launch(
      [
        ...(mode === "fixture"
          ? ["exec", "next", "start", serverRoot]
          : ["start"]),
        "--hostname",
        url.hostname,
        "--port",
        url.port || "80",
      ],
      browserEnv,
    );
    let startupError;
    server.on("error", (error) => {
      startupError = error;
    });
    const readinessMs = 60000;
    const deadline = Date.now() + readinessMs;
    while (true) {
      signals.signal.throwIfAborted();
      if (
        startupError ||
        server.exitCode !== null ||
        server.signalCode !== null
      )
        throw startupError || new Error("Frontend exited before readiness");
      if (Date.now() >= deadline)
        throw new Error(
          `Frontend readiness timed out after ${readinessMs / 1000}s`,
        );
      try {
        const response = await fetch(new URL(readyPath, url), {
          signal: AbortSignal.timeout(2000),
        });
        await response.body?.cancel();
        if (response.ok) break;
      } catch {
        /* retry until deadline, not forever */
      }
      await delay(250, undefined, { signal: signals.signal });
    }
    await command(
      [
        "exec",
        "cypress",
        "run",
        "--browser",
        env.CYPRESS_BROWSER || "chrome",
        "--spec",
        specs.map((spec) => `cypress/e2e/${spec}`).join(","),
      ],
      browserEnv,
    );
    await stop(server);
    server = undefined;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await stop(current);
  await stop(server);
  if (archiveFixture) await archiveFixture.close();
  if (sourceCache) await rm(sourceCache, { recursive: true, force: true });
  if (responseFixture)
    await rm(dirname(responseFixture), { recursive: true, force: true });
  console.log(
    `Browser build + suite: ${((Date.now() - started) / 1000).toFixed(1)}s`,
  );
}
