#!/usr/bin/env node
// Compares the public API's spec with the one in the last release and fails on a
// change that could break someone who already uses `/v1` (#901).
//
// It knows which changes are safe and refuses every other one, so a kind of change
// nobody thought of fails too. If a refused change is really safe, allow it here,
// with a test in ci/tests/check-public-api-spec.test.mjs.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SPEC = "backend/src/public-api/openapi.json";

/** Words for people. They say nothing a program depends on. */
const WORDS = new Set(["description", "summary", "example", "examples", "title"]);

/** Maps from a name to a schema: a new name breaks nobody, a missing one does. */
const NAMED = new Set(["properties", "headers", "content"]);

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** What changed between two JSON schemas. `sent` is what a caller sends; else it is an answer. */
function schemaChanges(before, after, at, sent) {
  const found = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const [old, now] = [before[key], after[key]];
    const where = `${at}/${key}`;
    if (same(old, now) || WORDS.has(key)) continue;
    if (NAMED.has(key) && isObject(old) && isObject(now)) {
      for (const [name, schema] of Object.entries(old))
        found.push(
          ...(name in now
            ? schemaChanges(schema, now[name], `${where}/${name}`, sent)
            : [`${where}/${name} was removed`]),
        );
    } else if (key === "required") {
      // An answer may promise more, and a caller may be asked for less.
      const [kept, given] = sent ? [now ?? [], old ?? []] : [old ?? [], now ?? []];
      for (const name of kept)
        if (!given.includes(name))
          found.push(`${at}/${name} is ${sent ? "now" : "no longer"} required`);
    } else if (key === "enum" && old && now) {
      // Callers may send more values, but must not meet one they do not know.
      const [kept, given] = sent ? [old, now] : [now, old];
      for (const value of kept)
        if (!given.includes(value))
          found.push(`${where} ${sent ? "lost" : "gained"} ${JSON.stringify(value)}`);
    } else if (sent && /^(maximum|maxLength)$/.test(key) && !(now < old)) {
      if (old === undefined) found.push(`${where} is a new limit`);
    } else if (sent && /^(minimum|minLength)$/.test(key) && !(now > old)) {
      if (old === undefined) found.push(`${where} is a new limit`);
    } else if (isObject(old) && isObject(now)) {
      found.push(...schemaChanges(old, now, where, sent));
    } else if (Array.isArray(old) && Array.isArray(now) && old.length === now.length) {
      old.forEach((entry, i) => {
        if (same(entry, now[i])) return;
        found.push(
          ...(isObject(entry) && isObject(now[i])
            ? schemaChanges(entry, now[i], `${where}/${i}`, sent)
            : [`${where}/${i} changed`]),
        );
      });
    } else found.push(`${where} changed`);
  }
  return found;
}

function parameterChanges(before = [], after = [], at) {
  const keyOf = ({ in: place, name }) => `${place} ${name}`;
  const now = new Map(after.map((parameter) => [keyOf(parameter), parameter]));
  const known = new Set(before.map(keyOf));
  return [
    ...before.flatMap((old) => {
      const where = `${at}/${old.name}`;
      const parameter = now.get(keyOf(old));
      if (!parameter) return [`${where} was removed`];
      const { schema, required, ...rest } = parameter;
      const { schema: oldSchema, required: wasRequired, ...oldRest } = old;
      return [
        ...(required && !wasRequired ? [`${where} is now required`] : []),
        ...schemaChanges(oldRest, rest, where, true),
        ...schemaChanges(oldSchema, schema, where, true),
      ];
    }),
    ...after
      .filter((parameter) => parameter.required && !known.has(keyOf(parameter)))
      .map(({ name }) => `${at}/${name} is new and required`),
  ];
}

/** Every change between two versions of the spec that could break a caller. */
export function breakingChanges(before, after) {
  const found = [];
  for (const [path, methods] of Object.entries(before.paths))
    for (const [method, old] of Object.entries(methods)) {
      const at = `${method.toUpperCase()} ${path}`;
      const now = after.paths[path]?.[method];
      if (!now) {
        found.push(`${at} was removed`);
        continue;
      }
      const { parameters, responses, tags: _, ...rest } = now;
      const { parameters: oldParameters, responses: oldResponses, tags: __, ...oldRest } = old;
      found.push(...schemaChanges(oldRest, rest, at, true));
      found.push(...parameterChanges(oldParameters, parameters, at));
      for (const [status, response] of Object.entries(oldResponses))
        found.push(
          ...(responses[status]
            ? schemaChanges(response, responses[status], `${at} ${status}`, false)
            : [`${at} ${status} was removed`]),
        );
    }
  // Named schemas are only used in answers; what a caller sends is written out in place.
  const schemas = after.components.schemas;
  for (const [name, old] of Object.entries(before.components.schemas))
    found.push(
      ...(schemas[name]
        ? schemaChanges(old, schemas[name], name, false)
        : [`${name} was removed`]),
    );
  if (!same(before.servers, after.servers)) found.push("servers changed");
  return found;
}

/** The newest `vX.Y.Z` tag of the canonical repository and its spec, if it has one. */
function released(root) {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
  const tag = git("ls-remote", "--tags", "--refs", "origin", "v*")
    .split("\n")
    .map((line) => line.split("refs/tags/")[1])
    .filter((name) => /^v\d+\.\d+\.\d+$/.test(name))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .at(-1);
  if (!tag) throw new Error("No release tag found");
  git("fetch", "-q", "--depth=1", "--no-tags", "origin", `refs/tags/${tag}`);
  const commit = git("rev-parse", "FETCH_HEAD^{commit}").trim();
  const exists = git("ls-tree", commit, "--", SPEC) !== "";
  return { tag, spec: exists ? JSON.parse(git("show", `${commit}:${SPEC}`)) : null };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const { tag, spec } = released(root);
  if (!spec) console.log(`${tag} has no public API spec, so nothing can break yet.`);
  else {
    const found = breakingChanges(spec, JSON.parse(readFileSync(join(root, SPEC), "utf8")));
    if (found.length) {
      console.error(
        `Compared with ${tag}, this would break people who use /v1. Keep the old form, or add the new one in /v2:\n- ${found.join("\n- ")}`,
      );
      process.exit(1);
    }
    console.log(`No breaking change since ${tag}.`);
  }
}
