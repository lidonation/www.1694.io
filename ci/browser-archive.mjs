import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { once } from "node:events";

// Mirrors PAGE_SIZE in backend/src/cip-history/history.controller.ts.
export const ARCHIVE_PAGE_SIZE = 20;

// Builds the reader's last-good cache entry from the checked-in CIP fixture,
// with a long code line appended for the horizontal-scroll regression.
export function cipSourceSnapshot(source, fetchedAt = new Date()) {
  const parts = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!parts) throw new Error("CIP fixture must start with front matter");
  const [, metadata, markdown] = parts;
  const field = (name) => {
    const value = metadata.match(new RegExp(`^${name}: (.+)$`, "m"))?.[1];
    if (!value?.trim()) throw new Error(`CIP fixture is missing ${name}`);
    return value.trim();
  };
  return {
    markdown:
      markdown.trim() + "\n\n```text\n" + "long-code-".repeat(150) + "\n```\n",
    title: field("Title"),
    status: field("Status"),
    created: field("Created"),
    commit: "a".repeat(40),
    changedAt: "2026-11-01T12:00:00Z",
    fetchedAt: fetchedAt.toISOString(),
  };
}

export async function startArchiveFixture(origin) {
  const url = new URL(origin);
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw new Error("Browser fixture API must be an HTTP loopback origin");
  const archive = JSON.parse(
    await readFile(
      new URL("../backend/src/cip-history/data/pr-380.json", import.meta.url),
      "utf8",
    ),
  );
  const profileStatuses = new Map();
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, url);
    if (request.method === "POST" && path.pathname === "/__profile-fixture") {
      let raw = "";
      for await (const chunk of request) {
        raw += chunk;
        if (raw.length > 4096) {
          response.writeHead(413).end();
          return;
        }
      }
      try {
        const { id, status } = JSON.parse(raw);
        if (typeof id !== "string" || ![200, 404, 503].includes(status))
          throw new Error("Invalid fixture");
        profileStatuses.set(id, status);
        response.writeHead(204).end();
      } catch {
        response.writeHead(400).end();
      }
      return;
    }
    const profile = path.pathname.match(/^\/dreps\/([^/]+)\/voter$/);
    if (request.method === "GET" && profile) {
      let id;
      try {
        id = decodeURIComponent(profile[1]);
      } catch {
        response.writeHead(400).end();
        return;
      }
      response.writeHead(profileStatuses.get(id) || 200, {
        "Content-Type": "application/json",
      });
      response.end(
        JSON.stringify({
          view: id,
          type: id.startsWith("drep_always_") ? "voting_option" : "drep",
          active: true,
          retired: false,
          metadata: null,
        }),
      );
      return;
    }
    if (request.method !== "GET" || path.pathname !== "/cip1694/history") {
      response.writeHead(404).end();
      return;
    }
    const value = path.searchParams.get("page") ?? "1";
    const page = Number(value);
    if (
      path.searchParams.getAll("page").length > 1 ||
      !/^[1-9]\d*$/.test(value) ||
      !Number.isSafeInteger(page)
    ) {
      response.writeHead(400).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        page,
        pageSize: ARCHIVE_PAGE_SIZE,
        total: archive.comments.length,
        comments: archive.comments.slice(
          (page - 1) * ARCHIVE_PAGE_SIZE,
          page * ARCHIVE_PAGE_SIZE,
        ),
      }),
    );
  });
  server.listen(Number(url.port || 80), url.hostname);
  await once(server, "listening");
  return {
    origin: `http://${url.hostname}:${server.address().port}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}
