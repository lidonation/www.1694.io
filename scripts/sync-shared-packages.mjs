#!/usr/bin/env node
// Copies shared packages into the app that runs this script (its working
// directory), so the app compiles, tests and bundles them as its own source.
//
// backend and queue-backend keep separate lockfiles and node_modules, so a
// shared package cannot be installed into both as a dependency. packages/* is
// the only copy in git; each app's copy is generated and gitignored. Bare
// imports in the copied files (axios, @nestjs/*, ioredis) resolve from the
// app's own node_modules, which is why the packages declare no dependencies.
//
// Run by the apps' build, start, test and lint scripts; run it by hand after
// switching branches if your editor shows missing ./shared imports.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Shared package -> path inside each app that receives it. */
const SHARED = [
  { from: "packages/http-client/src", to: "src/common/http/shared" },
  { from: "packages/og-queue/src", to: "src/og-images/queue" },
];

const app = process.cwd();
if (!existsSync(join(app, "package.json")) || !existsSync(join(app, "src"))) {
  console.error(`sync-shared-packages: run from an app directory, not ${app}`);
  process.exit(1);
}

for (const { from, to } of SHARED) {
  const source = join(root, from);
  const target = join(app, to);
  if (!existsSync(source)) {
    console.error(`sync-shared-packages: ${from} is missing`);
    process.exit(1);
  }
  // Replace the copy outright so a file deleted from the package goes too.
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const name of readdirSync(source)) {
    cpSync(join(source, name), join(target, name), { recursive: true });
  }
}
