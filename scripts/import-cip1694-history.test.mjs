import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { importHistory } from "./import-cip1694-history.mjs";
const root = "https://api.github.com/repos/cardano-foundation/CIPs";
const recorded = JSON.parse(
  await readFile(new URL("./fixtures/pr380-pages.json", import.meta.url)),
);
function transport(pages = recorded) {
  const calls = [];
  return {
    calls,
    fetch: async (url) => {
      calls.push(url);
      const page = pages[url];
      assert.ok(page, `Unexpected URL ${url}`);
      return new Response(JSON.stringify(page.body), {
        status: page.status ?? 200,
        headers: page.link ? { link: page.link } : {},
      });
    },
  };
}
test("imports both recorded comment kinds, follows pages, sorts and preserves review context", async () => {
  const api = transport();
  const archive = await importHistory(api.fetch);
  assert.equal(api.calls.length, 5);
  assert.equal(archive.comments.length, 4);
  assert.deepEqual(
    archive.comments.map((c) => c.createdAt),
    [...archive.comments.map((c) => c.createdAt)].sort(),
  );
  const review = archive.comments.find((c) => c.kind === "review");
  assert.ok(review.review.path);
  assert.ok(review.review.originalLine);
  assert.ok(review.url.includes("#discussion_r"));
  assert.equal(archive.counts.conversation, 2);
  assert.equal(archive.counts.review, 2);
});
test("does not silently publish incomplete imports or duplicate records", async () => {
  const pages = structuredClone(recorded);
  pages[`${root}/pulls/380`].body.comments = 3;
  await assert.rejects(importHistory(transport(pages).fetch), /count/i);
  const duplicates = structuredClone(recorded);
  duplicates[`${root}/issues/380/comments?per_page=100&page=2`].body =
    duplicates[`${root}/issues/380/comments?per_page=100&page=1`].body;
  await assert.rejects(
    importHistory(transport(duplicates).fetch),
    /duplicate/i,
  );
});
test("fails closed on HTTP failures, open PRs, malformed data and foreign pagination URLs", async () => {
  for (const mutate of [
    (p) => {
      p[`${root}/pulls/380`].status = 403;
    },
    (p) => {
      p[`${root}/pulls/380`].body.state = "open";
    },
    (p) => {
      p[`${root}/issues/380/comments?per_page=100&page=1`].body[0].created_at =
        "bad";
    },
    (p) => {
      p[`${root}/pulls/380/comments?per_page=100&page=1`].body[0].path = null;
    },
    (p) => {
      p[`${root}/issues/380/comments?per_page=100&page=1`].link =
        '<https://evil.invalid>; rel="next"';
    },
  ]) {
    const pages = structuredClone(recorded);
    mutate(pages);
    await assert.rejects(importHistory(transport(pages).fetch));
  }
});

test("accepts GitHub canonical repository-id pagination without accepting another repository", async () => {
  const pages = structuredClone(recorded);
  const named = `${root}/issues/380/comments?per_page=100&page=2`;
  const canonical =
    "https://api.github.com/repositories/254359549/issues/380/comments?per_page=100&page=2";
  pages[canonical] = pages[named];
  delete pages[named];
  pages[`${root}/issues/380/comments?per_page=100&page=1`].link =
    `<${canonical}>; rel="next"`;
  assert.equal(
    (await importHistory(transport(pages).fetch)).comments.length,
    4,
  );
  pages[`${root}/issues/380/comments?per_page=100&page=1`].link =
    `<${canonical.replace("254359549", "1")}>; rel="next"`;
  await assert.rejects(importHistory(transport(pages).fetch), /Foreign/);
});
