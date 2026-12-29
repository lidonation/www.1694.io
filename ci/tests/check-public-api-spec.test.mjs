import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { breakingChanges } from "../check-public-api-spec.mjs";

const SPEC = "backend/src/public-api/openapi.json";
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const spec = JSON.parse(readFileSync(join(root, SPEC), "utf8"));

const LIST = "/v1/governance-actions";
/** The spec after `edit`, given its schemas and the list route. */
function edited(edit) {
  const copy = structuredClone(spec);
  edit({
    action: copy.components.schemas.GovernanceAction,
    list: copy.paths[LIST].get,
    parameter: (name) => copy.paths[LIST].get.parameters.find((p) => p.name === name),
    copy,
  });
  return copy;
}

const breaking = {
  "a removed field": ({ action }) => delete action.properties.title,
  "a renamed field": ({ action }) => {
    action.properties.name = action.properties.title;
    delete action.properties.title;
  },
  "a changed type": ({ action }) => (action.properties.certIndex.type = "string"),
  "a field that can now be null": ({ action }) =>
    (action.properties.txHash = { anyOf: [action.properties.txHash, { type: "null" }] }),
  "a field that is no longer always there": ({ action }) => action.required.pop(),
  "a new value in an answer": ({ action }) => action.properties.status.enum.push("paused"),
  "a removed nested field": ({ action }) =>
    delete action.properties.document.properties.abstract,
  "a new required input": ({ list }) =>
    list.parameters.push({ name: "era", in: "query", required: true, schema: {} }),
  "an input that is now required": ({ parameter }) => (parameter("q").required = true),
  "a removed input": ({ list }) => list.parameters.shift(),
  "an input value that is no longer accepted": ({ parameter }) =>
    parameter("status").schema.enum.pop(),
  "a smaller page": ({ parameter }) => (parameter("pageSize").schema.maximum = 10),
  "another default": ({ parameter }) => (parameter("sort").schema.default = "oldest"),
  "a new limit on an input": ({ parameter }) => (parameter("q").schema.minLength = 3),
  "a removed route": ({ copy }) => delete copy.paths[LIST],
  "a renamed operation": ({ list }) => (list.operationId = "actions"),
  "a removed answer": ({ list }) => delete list.responses[503],
  "another content type": ({ list }) => {
    list.responses[200].content = { "text/csv": {} };
  },
};
for (const [name, edit] of Object.entries(breaking))
  test(`refuses ${name}`, () => {
    assert.notDeepEqual(breakingChanges(spec, edited(edit)), []);
  });

const safe = {
  "no change": () => {},
  "a new optional field": ({ action }) => (action.properties.url = { type: "string" }),
  "a new field that is always there": ({ action }) => {
    action.properties.url = { type: "string" };
    action.required.push("url");
  },
  "a new optional input": ({ list }) =>
    list.parameters.push({ name: "era", in: "query", required: false, schema: {} }),
  "a new input value": ({ parameter }) => parameter("sort").schema.enum.push("title"),
  "a larger page": ({ parameter }) => (parameter("pageSize").schema.maximum = 100),
  "a new header and error": ({ list }) => {
    list.responses[200].headers.ETag = { schema: { type: "string" } };
    list.responses[429] = { description: "Too many requests" };
  },
  "a new route and schema": ({ copy }) => {
    copy.paths["/v1/new-route"] = copy.paths[LIST];
    copy.components.schemas.NewRecord = { type: "object" };
  },
  "new words and order": ({ copy, action, list }) => {
    action.description = "Other words";
    list.summary = "Other words";
    list.parameters.reverse();
    list.tags = ["Actions"];
    copy.info.description = "Other words";
  },
};
for (const [name, edit] of Object.entries(safe))
  test(`accepts ${name}`, () => {
    assert.deepEqual(breakingChanges(spec, edited(edit)), []);
  });

test("compares with the newest release tag", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "public-api-spec-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
      cwd: dir,
      stdio: "pipe",
    });
  const write = (value) => writeFileSync(join(dir, SPEC), JSON.stringify(value));
  const check = () =>
    spawnSync("node", ["ci/check-public-api-spec.mjs"], { cwd: dir, encoding: "utf8" });
  const release = (tag) => {
    git("add", ".");
    git("commit", "-qm", tag, "--allow-empty");
    git("tag", tag);
  };

  git("init", "-q");
  git("remote", "add", "origin", dir);
  mkdirSync(join(dir, "ci"));
  cpSync(join(root, "ci/check-public-api-spec.mjs"), join(dir, "ci/check-public-api-spec.mjs"));
  assert.equal(check().status, 1, "no release to compare with");

  release("v2.9.0");
  mkdirSync(join(dir, dirname(SPEC)), { recursive: true });
  write(edited(breaking["a removed field"]));
  assert.equal(check().status, 0, "the last release has no spec");

  // 2.10.0 is newer than 2.9.0, and an older or odd tag does not count.
  write(spec);
  release("v2.10.0");
  git("tag", "v3-old", "v2.9.0");
  assert.equal(check().status, 0);
  write(edited(safe["a new optional field"]));
  assert.equal(check().status, 0);
  write(edited(breaking["a renamed field"]));
  const { status, stderr } = check();
  assert.equal(status, 1);
  assert.match(stderr, /v2\.10\.0[\s\S]*properties\/title was removed/);
});
