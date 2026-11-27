import { writeFile, rename, readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";

const apiRoot = "https://api.github.com/repos/cardano-foundation/CIPs";
const original = "https://github.com/cardano-foundation/CIPs/pull/380";

export async function importHistory(request = fetch) {
  async function get(url) {
    const response = await request(url, {
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(process.env.GH_TOKEN
          ? { Authorization: `Bearer ${process.env.GH_TOKEN}` }
          : {}),
      },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok)
      throw new Error(`GitHub returned ${response.status} for ${url}`);
    return { body: await response.json(), link: response.headers.get("link") };
  }
  const { body: pr } = await get(`${apiRoot}/pulls/380`);
  if (pr.state !== "closed" || !pr.merged_at || pr.html_url !== original)
    throw new Error("Expected the merged, closed original PR");
  const comments = [];
  const seen = new Set();
  for (const [kind, endpoint, expected] of [
    ["conversation", "issues/380/comments", pr.comments],
    ["review", "pulls/380/comments", pr.review_comments],
  ]) {
    const endpointUrl = `${apiRoot}/${endpoint}`;
    let url = `${endpointUrl}?per_page=100&page=1`;
    const visited = new Set();
    let count = 0;
    while (url) {
      if (visited.has(url) || visited.size >= 100)
        throw new Error("Pagination cycle or limit");
      const parsed = new URL(url);
      if (
        ![
          endpointUrl,
          `https://api.github.com/repositories/254359549/${endpoint}`,
        ].includes(parsed.origin + parsed.pathname)
      )
        throw new Error("Foreign pagination URL");
      visited.add(url);
      const { body, link } = await get(url);
      if (!Array.isArray(body)) throw new Error("Expected a comment page");
      for (const item of body) {
        const id = `${kind}:${item.id}`;
        if (seen.has(id)) throw new Error(`Duplicate comment ${id}`);
        if (
          !Number.isSafeInteger(item.id) ||
          !Number.isFinite(Date.parse(item.created_at)) ||
          typeof item.body !== "string" ||
          !item.html_url?.startsWith(original + "#")
        )
          throw new Error(`Malformed comment ${id}`);
        if (
          kind === "review" &&
          (typeof item.path !== "string" ||
            !item.path ||
            ![item.line, item.original_line].some(
              (line) => Number.isInteger(line) && line > 0,
            ))
        )
          throw new Error(`Missing review location ${id}`);
        seen.add(id);
        comments.push({
          id,
          kind,
          author: item.user?.login ?? "[deleted]",
          createdAt: item.created_at,
          body: item.body,
          url: item.html_url,
          ...(kind === "review"
            ? {
                review: {
                  path: item.path,
                  line: item.line,
                  originalLine: item.original_line,
                  startLine: item.start_line ?? null,
                  originalStartLine: item.original_start_line ?? null,
                  side: item.side,
                  commitId: item.commit_id,
                  originalCommitId: item.original_commit_id,
                  inReplyToId: item.in_reply_to_id ?? null,
                },
              }
            : {}),
        });
        count++;
      }
      url = link?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
    }
    if (count !== expected)
      throw new Error(
        `${kind} count ${count} does not match GitHub ${expected}`,
      );
  }
  comments.sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
  return {
    source: original,
    openedAt: pr.created_at,
    mergedAt: pr.merged_at,
    lastCommentAt: comments.at(-1)?.createdAt,
    counts: { conversation: pr.comments, review: pr.review_comments },
    comments,
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const output = new URL(
    "../backend/src/cip-history/data/pr-380.json",
    import.meta.url,
  );
  const archive = await importHistory();
  if (archive.counts.conversation !== 303 || archive.counts.review !== 450)
    throw new Error(
      "Historical totals changed; investigate before updating the archive contract",
    );
  const json = JSON.stringify(archive, null, 2) + "\n";
  if (process.argv.includes("--check")) {
    if ((await readFile(output, "utf8")) !== json)
      throw new Error("Committed archive differs from GitHub");
    console.log(
      "Archive matches GitHub: 303 conversation + 450 review comments",
    );
  } else {
    const temporary = new URL(output.href + `.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, json);
      await rename(temporary, output);
    } finally {
      await rm(temporary, { force: true });
    }
    console.log(`Archived ${archive.comments.length} comments`);
  }
}
