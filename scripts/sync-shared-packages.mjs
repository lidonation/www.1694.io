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
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Shared package -> path inside each app that receives it. `apps` limits an
 * entry to apps with those package.json names. A `module` entry is a single source
 * file (JSON or SVG) wrapped as a TypeScript default export, so the app
 * compiles it like code and needs no runtime asset or JSON loader. `pick` keeps only
 * those paths of a JSON file, each under its last segment. `rewrite` replaces a
 * path in the imports of the copied files.
 */
const SHARED = [
  { from: "packages/http-client/src", to: "src/common/http/shared" },
  { from: "packages/og-queue/src", to: "src/og-images/queue" },
  // Live settings from the private CMS (#727); the queue backend reads them too (#806).
  { from: "packages/runtime-config/src", to: "src/runtime-config/shared" },
  // Chat channels, wording and links; the queue sends what the backend queues (#810).
  { from: "packages/notifications/src", to: "src/notifications/shared" },
  // Chain reads and the notice writer behind the API and the notice jobs (#811).
  { from: "packages/governance-core/src", to: "src/governance-core" },
  // Survey, platform wallet and gateway rules the publisher shares with the API (#809).
  { from: "packages/action-surveys/src", to: "src/action-surveys/shared" },
  // Mail transport and approvals; the queue sends what the backend records (#812).
  { from: "packages/mail/src", to: "src/mail/shared" },
  // What the API shares with the refresh and clean-up jobs (#814).
  { from: "packages/upkeep/src", to: "src/upkeep/shared" },
  // Which Catalyst proposals belong to an entity; the queue saves them, the API reads them (#914).
  { from: "packages/catalyst/src", to: "src/catalyst/shared" },
  // The tools the MCP server offers (#858); the frontend imports the package directly.
  {
    from: "packages/agent-tools/src",
    to: "src/mcp/agent-tools",
    apps: ["back-end"],
    // The app's copy of the other package has no `src` level.
    rewrite: ["../../governance-core/src/", "../../governance-core/"],
  },
  // Limits of `/v1` that the docs also state (#902); the frontend imports the package directly.
  { from: "packages/public-api/src", to: "src/public-api/shared", apps: ["back-end"] },
  // OG component kit (#803); only the renderer uses it.
  { from: "packages/og-kit/src", to: "src/og-images/kit", apps: ["queue-backend"] },
  {
    from: "docs/specs/ui-ux/assets/tokens.json",
    module: "src/og-images/kit/generated/design-tokens.ts",
    apps: ["queue-backend"],
  },
  {
    from: "docs/specs/ui-ux/assets/brand/1694-wordmark-dark.svg",
    module: "src/og-images/kit/generated/wordmark-dark.ts",
    apps: ["queue-backend"],
  },
  // Notice wording: chats read the translations the inbox shows.
  ...["de", "en", "ja", "sw", "vi", "zh"].map((locale) => ({
    from: `frontend/messages/${locale}.json`,
    pick: ["notificationMenu.notices", "notificationMenu.vote"],
    module: `src/notifications/shared/messages/${locale}.ts`,
  })),
];

const picked = (json, paths) =>
  paths
    ? Object.fromEntries(
        paths.map((path) => {
          const keys = path.split(".");
          return [keys.at(-1), keys.reduce((node, key) => node[key], json)];
        }),
      )
    : json;

const app = process.cwd();
if (!existsSync(join(app, "package.json")) || !existsSync(join(app, "src"))) {
  console.error(`sync-shared-packages: run from an app directory, not ${app}`);
  process.exit(1);
}
// The package name, not the directory: images build the app in /usr/src/app.
const appName = JSON.parse(readFileSync(join(app, "package.json"), "utf8")).name;

const entries = SHARED.filter((entry) => !entry.apps || entry.apps.includes(appName));
for (const entry of entries) {
  const source = join(root, entry.from);
  if (!existsSync(source)) {
    console.error(`sync-shared-packages: ${entry.from} is missing`);
    process.exit(1);
  }
  if (entry.module) continue;
  const target = join(app, entry.to);
  // Replace the copy outright so a file deleted from the package goes too.
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const name of readdirSync(source)) {
    cpSync(join(source, name), join(target, name), { recursive: true });
  }
  if (!entry.rewrite) continue;
  for (const name of readdirSync(target, { recursive: true })) {
    if (!name.endsWith(".ts")) continue;
    const file = join(target, name);
    const [from, to] = entry.rewrite;
    writeFileSync(file, readFileSync(file, "utf8").replaceAll(`'${from}`, `'${to}`));
  }
}

// Wrapped files land inside copied directories, so write them last.
for (const entry of entries.filter((entry) => entry.module)) {
  const text = readFileSync(join(root, entry.from), "utf8");
  const value = entry.from.endsWith(".json")
    ? JSON.stringify(picked(JSON.parse(text), entry.pick), null, 2)
    : JSON.stringify(text);
  const target = join(app, entry.module);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(
    target,
    `// Generated from ${entry.from} by scripts/sync-shared-packages.mjs; do not edit.\n` +
      "/* eslint-disable */\n" +
      `const value = ${value} as const;\nexport default value;\n`,
  );
}
