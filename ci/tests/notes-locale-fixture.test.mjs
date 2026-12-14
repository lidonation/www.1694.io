import assert from "node:assert/strict";
import test from "node:test";
import { startArchiveFixture } from "../browser-archive.mjs";

test("locale Notes public seed is opt-in, anonymous, and never includes the browser owner note", async () => {
  const fixture = await startArchiveFixture("http://127.0.0.1:0");
  const get = (path, init) => fetch(fixture.origin + path, init);
  try {
    assert.equal((await get("/notes/drep/7")).status, 404);
    assert.equal(
      (await get("/__notes-locale-fixture?enabled=true", { method: "POST" }))
        .status,
      204,
    );
    for (const headers of [
      {},
      { cookie: "session=unverified" },
      { "x-note-delete-reader": "owner" },
    ]) {
      const response = await get("/notes/drep/7", { headers });
      assert.equal(response.status, 200);
      const page = await response.json();
      assert.equal(page.reader, "anonymous");
      assert.equal(page.notes.length, 10);
      assert.ok(page.notes.every((note) => note.sharing === "everyone"));
      assert.equal(page.notes[0].title, "Maoni ya DRep 日本語");
      assert.ok(!JSON.stringify(page).includes("Owner-only locale note"));
    }
    for (const path of [
      "/notes/all?page=1",
      "/notes/drep/8",
      "/notes/7/single",
      "/unrelated",
    ]) {
      assert.equal((await get(path)).status, 404, path);
    }
    assert.equal((await get("/notes/drep/7", { method: "POST" })).status, 404);
    assert.equal(
      (await get("/__notes-locale-fixture?enabled=false", { method: "POST" }))
        .status,
      204,
    );
    assert.equal((await get("/notes/drep/7")).status, 404);
    await get("/__global-notes-fixture?mode=public");
    const globalBefore = await (await get("/notes/drep/7")).json();
    await get("/__notes-locale-fixture?enabled=true", { method: "POST" });
    assert.equal(
      (await (await get("/notes/drep/7")).json()).notes[0].title,
      "Maoni ya DRep 日本語",
    );
    await get("/__notes-locale-fixture?enabled=false", { method: "POST" });
    assert.deepEqual(await (await get("/notes/drep/7")).json(), globalBefore);
    await get("/__note-delete-reset?failures=1", { method: "POST" });
    const ownerHeaders = { "x-note-delete-reader": "owner" };
    const deletionBefore = await (
      await get("/notes/drep/7", { headers: ownerHeaders })
    ).json();
    await get("/__notes-locale-fixture?enabled=true", { method: "POST" });
    assert.equal(
      (await (await get("/notes/drep/7")).json()).reader,
      "anonymous",
    );
    await get("/__notes-locale-fixture?enabled=false", { method: "POST" });
    assert.deepEqual(
      await (await get("/notes/drep/7", { headers: ownerHeaders })).json(),
      deletionBefore,
    );
  } finally {
    await fixture.close();
  }
});
