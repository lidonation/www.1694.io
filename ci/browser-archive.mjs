import { createEntityEditFixture } from "../frontend/scripts/entity-edit-fixture.mjs";
import { createGlobalNotesFixture } from "../frontend/scripts/global-notes-fixture.mjs";
import { createNotesLocaleFixture } from "../frontend/scripts/notes-locale-fixture.mjs";
import { createNoteDeleteFixture } from "../frontend/scripts/note-delete-fixture.mjs";
import { createMboDirectoryFixture } from "../frontend/scripts/mbo-directory-fixture.mjs";
import { createEntitiesBrowserFixture } from "../frontend/scripts/entities-browser-fixture.mjs";
import { createPulseBrowserFixture } from "../frontend/scripts/pulse-browser-fixture.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import { createConstitutionFixture } from "../frontend/scripts/constitution-fixture.mjs";
import { decisionFixtureResponse } from "../frontend/scripts/decision-fixture.mjs";
import { proposalFrameFixtureResponse } from "../frontend/scripts/proposal-frame-fixture.mjs";
import { surveyListFixture, surveyStatesFixtureResponse } from "../frontend/scripts/survey-states-fixture.mjs";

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
  const constitutionFixture = createConstitutionFixture("preview");
  const directory = JSON.parse(
    await readFile(
      new URL(
        "../frontend/cypress/fixtures/directoryAcceptance.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const seo = JSON.parse(
    await readFile(
      new URL("../frontend/cypress/fixtures/publicSeo.json", import.meta.url),
      "utf8",
    ),
  );
  const proposalDetailFixture = JSON.parse(
    await readFile(
      new URL("../frontend/cypress/fixtures/proposal-detail.json", import.meta.url),
      "utf8",
    ),
  );
  const onchainProposal = JSON.parse(
    await readFile(
      new URL("../frontend/cypress/fixtures/cycle-proposal-list.json", import.meta.url),
      "utf8",
    ),
  ).data[0];
  const grantProposal = JSON.parse(
    await readFile(
      new URL("../frontend/cypress/fixtures/proposal-grant.json", import.meta.url),
      "utf8",
    ),
  );
  const onchainProposalPath = `/actions-proposals/records/${encodeURIComponent(onchainProposal.id)}`;
  // Every shard serves the #420 record cases used by the governance action specs.
  const actionCards = JSON.parse(
    await readFile(
      new URL(
        "../frontend/cypress/fixtures/governance-action-cards.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  // A funded action with milestones, which has the Work done tab (#980).
  const fundedAction = JSON.parse(
    await readFile(
      new URL(
        "../frontend/cypress/fixtures/governance-action-work.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const cardRecords = new Map(
    [...actionCards.cases, fundedAction].map(({ record }) => [
      record.id,
      record,
    ]),
  );
  const actionFixture = JSON.parse(
    await readFile(
      new URL(
        "../frontend/cypress/fixtures/governance-action-route.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const actionList = JSON.parse(
    await readFile(new URL("../frontend/cypress/fixtures/governance-action-list.json", import.meta.url), "utf8"),
  );
  const actionVotes = JSON.parse(
    await readFile(new URL("../frontend/cypress/fixtures/governance-action-votes.json", import.meta.url), "utf8"),
  );
  let actionPageState = { status: 200, stale: false, delay: 0, longText: false };
  // A published text far longer than the page shows at first (#957).
  const longText = (name) =>
    Array.from({ length: 30 }, (_, n) => `${name} paragraph ${n + 1}. ${"A plain published sentence. ".repeat(8)}`).join("\n\n");
  const longAnchor = {
    ...actionFixture.record.anchor,
    abstract: longText("Abstract"),
    motivation: longText("Motivation"),
    rationale: `${longText("Rationale")}\n\n[The last link](https://example.com/last)\n\nThe very last words.`,
  };
  let actionListState = { status: 200, empty: false, stale: false, delay: 0 };
  const profileStatuses = new Map();
  let publicSeo = false;
  // Off by default: the other proposal specs stub the list in the browser.
  let proposalFrame = false;
  const pulse = createPulseBrowserFixture();
  const entities = createEntitiesBrowserFixture();
  const entityEdit = createEntityEditFixture();
  const mboDirectory = createMboDirectoryFixture();
  const globalNotes = createGlobalNotesFixture();
  const notesLocale = createNotesLocaleFixture();
  const noteDelete = createNoteDeleteFixture("drep1qyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqsz69txu6");
  const server = createServer(async (request, response) => {
    if (notesLocale(request, response)) return;
    if (globalNotes(request, response)) return;
    if (noteDelete(request, response)) return;
    const path = new URL(request.url, url);
    if (await mboDirectory(request, response, path)) return;
    if (await entityEdit(request, response, path)) return;
    if (await entities(request, response, path)) return;
    if (
      path.pathname === "/__pulse" ||
      path.pathname === "/misc/activity" ||
      path.pathname.startsWith("/misc/activity/")
    ) {
      await pulse.handle(request, response);
      return;
    }
    if (request.method === "POST" && path.pathname === "/__action-page-fixture") {
      let raw = "";
      for await (const chunk of request) {
        raw += chunk;
        if (raw.length > 4096) {
          response.writeHead(413).end();
          return;
        }
      }
      try {
        const next = { status: 200, stale: false, delay: 0, longText: false, ...JSON.parse(raw) };
        if (
          typeof next.longText !== "boolean" ||
          ![200, 404, 500, 503].includes(next.status) ||
          (next.stale !== null && typeof next.stale !== "boolean") ||
          !Number.isInteger(next.delay) || next.delay < 0 || next.delay > 10000
        ) throw new Error("Invalid action page fixture");
        actionPageState = next;
        response.writeHead(204).end();
      } catch {
        response.writeHead(400).end();
      }
      return;
    }
    if (request.method === "POST" && path.pathname === "/__action-list-fixture") {
      let raw = "";
      for await (const chunk of request) {
        raw += chunk;
        if (raw.length > 4096) {
          response.writeHead(413).end();
          return;
        }
      }
      try {
        const input = JSON.parse(raw);
        const next = { status: 200, empty: false, stale: false, delay: 0, ...input };
        if (
          ![200, 503].includes(next.status) ||
          typeof next.empty !== "boolean" || typeof next.stale !== "boolean" ||
          !Number.isInteger(next.delay) || next.delay < 0 || next.delay > 10000
        ) throw new Error("Invalid action list fixture");
        actionListState = next;
        response.writeHead(204).end();
      } catch {
        response.writeHead(400).end();
      }
      return;
    }
    const survey = request.method === "GET" && surveyStatesFixtureResponse(path.pathname);
    if (survey) {
      response.writeHead(survey.status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      response.end(JSON.stringify(survey.body));
      return;
    }
    const decision = request.method === "GET" && decisionFixtureResponse(path.pathname);
    if (decision) {
      response.writeHead(decision.status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      response.end(JSON.stringify(decision.body));
      return;
    }
    const frame =
      proposalFrame && request.method === "GET" && proposalFrameFixtureResponse(path);
    if (frame) {
      response.writeHead(frame.status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      response.end(JSON.stringify(frame.body));
      return;
    }
    if (
      request.method === "POST" &&
      ["/__profile-fixture", "/__public-seo-fixture", "/__proposal-frame-fixture"].includes(path.pathname)
    ) {
      let raw = "";
      for await (const chunk of request) {
        raw += chunk;
        if (raw.length > 4096) {
          response.writeHead(413).end();
          return;
        }
      }
      try {
        const input = JSON.parse(raw);
        if (path.pathname === "/__public-seo-fixture") {
          if (typeof input.enabled !== "boolean")
            throw new Error("Invalid fixture");
          publicSeo = input.enabled;
        } else if (path.pathname === "/__proposal-frame-fixture") {
          if (typeof input.enabled !== "boolean")
            throw new Error("Invalid fixture");
          proposalFrame = input.enabled;
        } else {
          const { id, status } = input;
          if (typeof id !== "string" || ![200, 404, 503].includes(status))
            throw new Error("Invalid fixture");
          profileStatuses.set(id, status);
        }
        response.writeHead(204).end();
      } catch {
        response.writeHead(400).end();
      }
      return;
    }
    // An upstream failure, distinct from a missing record, for the retry check.
    if (
      request.method === "GET" &&
      ["/actions-proposals/503", "/actions-proposals/records/503"].includes(path.pathname)
    ) {
      response.writeHead(503, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: "fixture unavailable" }));
      return;
    }
    if (request.method === "GET" && path.pathname === onchainProposalPath) {
      response.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      response.end(JSON.stringify({
        data: null,
        record: {
          ...proposalDetailFixture.record,
          id: onchainProposal.id,
          title: onchainProposal.title,
          action: onchainProposal.action,
          requested: onchainProposal.requested,
          group: { slug: onchainProposal.group, name: "Intersect" },
          cycle: { slug: onchainProposal.cycle, label: "2025 Cardano Budget", state: "closed" },
        },
      }));
      return;
    }
    if (
      request.method === "GET" &&
      path.pathname === `/actions-proposals/records/${grantProposal.record.id}`
    ) {
      response.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      response.end(JSON.stringify(grantProposal));
      return;
    }
    if (request.method === "GET" && path.pathname === "/actions-proposals/20") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(proposalDetailFixture));
      return;
    }
    if (request.method === "GET" && path.pathname === "/governance-actions") {
      const snapshot = { ...actionListState };
      if (snapshot.delay) await new Promise((resolve) => setTimeout(resolve, snapshot.delay));
      if (snapshot.status !== 200) {
        response.writeHead(snapshot.status, { "Content-Type": "application/json" }).end("{}");
        return;
      }
      const page = Number(path.searchParams.get("page") || 1);
      const query = (path.searchParams.get("q") || "").toLowerCase();
      const type = path.searchParams.get("type");
      const status = path.searchParams.get("status");
      const rows = (snapshot.empty ? [] : actionList.data).filter((row) =>
        (!query || [row.title, row.id, row.txHash].some((value) => value?.toLowerCase().includes(query))) &&
        (!type || row.type === type) && (!status || row.status === status),
      );
      if (path.searchParams.get("sort") === "oldest") rows.reverse();
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        ...actionList, data: rows.slice((page - 1) * 10, page * 10),
        totalItems: rows.length, totalPages: Math.ceil(rows.length / 10),
        currentPage: page, itemsPerPage: 10,
        stale: snapshot.stale, epoch: snapshot.stale ? 668 : 670,
        updatedAt: "2026-11-20T00:00:00Z",
      }));
      return;
    }
    const votesOf = path.pathname.match(/^\/proposals\/([^/]+)\/votes$/);
    if (request.method === "GET" && votesOf) {
      if (path.searchParams.get("q") === "fixture-failed") {
        response.writeHead(503, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ error: "fixture unavailable" }));
        return;
      }
      // The fixture action has votes; every other listed action has none.
      const voted = votesOf[1] === actionFixture.record.id;
      const body = path.searchParams.get("body") || "dreps";
      const size = Number(path.searchParams.get("pageSize") || 10);
      const zero = { yes: 0, no: 0, abstain: 0, didNotVote: 0 };
      const source = voted && Object.hasOwn(actionVotes.items, body) ? actionVotes.items[body] : [];
      const expanded = [...source];
      if (source.length && body !== "committee") {
        const counts = actionVotes.counts[body];
        for (const vote of ["yes", "no", "abstain"]) {
          const missing = counts[vote] - source.filter(row => row.vote === vote).length;
          for (let n = 0; n < missing; n++) expanded.push({
            voterId: `${body === "dreps" ? "drep1" : "pool1"}fixture${vote}${n}`,
            name: `Fixture ${body} ${vote} ${n}`, vote,
            votingPowerLovelace: String(1000000 + n), epoch: 643,
          });
        }
      }
      // Enough rationales for two pages of the list (#957).
      if (voted && body === "dreps" && actionPageState.longText)
        for (let n = 0; n < 30; n++)
          expanded[n] = {
            rationale: { url: "https://example.org/rationale.json", hash: "ab".repeat(32) },
            ...expanded[n],
          };
      const q = (path.searchParams.get("q") || "").toLowerCase();
      const vote = path.searchParams.get("vote");
      const sort = path.searchParams.get("sort") || "power";
      const filtered = expanded.filter(row => (!vote || row.vote === vote) &&
        (!q || [row.name, row.voterId, row.ticker].some(value => value?.toLowerCase().includes(q))));
      filtered.sort((a,b) => {
        if (sort === "power") {
          const left = BigInt(a.votingPowerLovelace || "0");
          const right = BigInt(b.votingPowerLovelace || "0");
          if (left === right) return a.voterId.localeCompare(b.voterId);
          return left > right ? -1 : 1;
        }
        return (sort === "newest" ? -1 : 1) * ((a.epoch || 0) - (b.epoch || 0));
      });
      const page = Number(path.searchParams.get("page") || 1);
      const rows = filtered.slice((page - 1) * size, page * size);
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        id: `${"ab".repeat(32)}#0`, canonicalId: votesOf[1],
        items: rows.map((row) => ({
          name: null, ticker: null, isScript: null, votingPowerLovelace: null,
          powerEpoch: null, powerSource: null, date: null, txHash: null,
          rationale: null, replacedVote: null, ...row,
        })),
        meta: { totalItems: filtered.length, currentPage: page, itemsPerPage: size, totalPages: Math.ceil(filtered.length / size) },
        counts: voted ? actionVotes.counts : { dreps: zero, pools: zero, committee: zero },
        committeeState: "available",
      }));
      return;
    }
    // One action has a rendered preview card; the others use the default card.
    if (
      request.method === "GET" &&
      path.pathname === `/og/governance-action/${actionFixture.record.id}`
    ) {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ hash: actionFixture.ogImageHash }));
      return;
    }
    if (request.method === "GET" && path.pathname.startsWith("/governance-actions/")) {
      const id = path.pathname.slice("/governance-actions/".length);
      if (id === actionFixture.record.id) {
        const snapshot = { ...actionPageState };
        if (snapshot.delay) await new Promise((resolve) => setTimeout(resolve, snapshot.delay));
        response.writeHead(snapshot.status, { "Content-Type": "application/json" });
        response.end(JSON.stringify(snapshot.status === 200 ? {
          ...actionFixture.record,
          ...(snapshot.longText ? { anchor: longAnchor } : {}),
          stale: snapshot.stale,
          epoch: snapshot.stale === false ? 670 : 668,
        } : {}));
        return;
      }
      const cardRecord = cardRecords.get(id);
      if (cardRecord) {
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify(cardRecord));
        return;
      }
      let status = 404;
      if (id === actionFixture.record.id) status = 200;
      else if (id === actionFixture.unavailableId) status = 503;
      const listed = actionList.data.find(row => row.id === id);
      if (listed) status = 200;
      response.writeHead(status, { "Content-Type": "application/json" });
      let record = {};
      if (status === 200) record = actionFixture.record;
      if (listed && id !== actionFixture.record.id)
        record = { ...actionFixture.record, id, title: listed.title, type: listed.type };
      response.end(JSON.stringify(record));
      return;
    }
    // Real comments, so a page that starts to send them in its HTML is noticed.
    const seoComments = {
      "/comments/1/note": seo.comments.note,
      "/actions-proposals/20/comments": seo.comments.proposal,
    }[path.pathname];
    if (publicSeo && request.method === "GET" && seoComments) {
      response.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      response.end(JSON.stringify(seoComments));
      return;
    }
    if (publicSeo && request.method === "GET" && path.pathname === "/surveys") {
      response.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      response.end(JSON.stringify(surveyListFixture));
      return;
    }
    const constitution =
      publicSeo && request.method === "GET" && constitutionFixture(path);
    if (constitution) {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(constitution));
      return;
    }
    if (publicSeo && request.method === "GET" && path.pathname === "/dreps") {
      const page = Number(path.searchParams.get("page") || 1);
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(
        JSON.stringify({
          ...directory,
          data: page === 2 ? directory.page2.data : directory.data,
          currentPage: page,
        }),
      );
      return;
    }
    if (
      request.method === "GET" &&
      path.pathname === "/dreps/vote-rationale" &&
      path.searchParams.get("url") === "https://example.org/rationale.json" &&
      path.searchParams.get("hash") === "ab".repeat(32)
    ) {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(
        JSON.stringify({ body: { comment: "A public vote rationale." } }),
      );
      return;
    }
    const phase8 = path.pathname.match(
      /^\/dreps\/([^/]+)\/(activity(?:\/figures)?|gov-actions-votes(?:\/locate)?)$/,
    );
    if (request.method === "GET" && phase8) {
      const { TIMELINE_TEST_ID, timelineFixturePage, timelineFiguresFixture } =
        await import("../frontend/src/tests/fixtures/timeline.ts");
      // Timeline requests can use the legacy key-hash spelling of the same DRep.
      const legacyFixtureId =
        "drep1jnmmkfwpta0yuwjchw0gu6csh75vy62088egy9n67d0zc7sn83m";
      if ([TIMELINE_TEST_ID, legacyFixtureId].includes(phase8[1])) {
        const { voteActionId, votesPage } =
          await import("../frontend/src/tests/fixtures/votes.ts");
        const actionId = voteActionId(5);
        const endpoint = phase8[2];
        let body;
        if (endpoint === "activity") {
          body = timelineFixturePage(
            path.searchParams.get("cursor") ?? undefined,
            path.searchParams.get("loadDirection") ?? "older",
          );
          for (const epoch of body.epochs) {
            for (const event of epoch.items) {
              if (event.type === "voting_activity") {
                event.gov_action_proposal_id = actionId;
                event.proposal.txHash = "ab".repeat(32);
              }
            }
          }
        } else if (endpoint === "activity/figures") {
          body = timelineFiguresFixture;
        } else if (endpoint.endsWith("/locate")) {
          const requested = path.searchParams.get("actionId");
          const found = requested === actionId;
          body = {
            actionId: requested,
            found,
            currentPage: found ? 2 : null,
            itemsPerPage: 5,
            page: found ? votesPage(2) : null,
          };
        } else {
          body = votesPage(Number(path.searchParams.get("page") || 1));
        }
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify(body));
        return;
      }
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
        JSON.stringify(
          publicSeo && id === seo.lookupId
            ? seo.profile
            : publicSeo && id === seo.unverified.view
              ? seo.unverified
            : {
                view: id,
                type: id.startsWith("drep_always_") ? "voting_option" : "drep",
                active: true,
                retired: false,
                metadata: null,
                // Synthetic note author shared by the locale browser fixture.
                ...(id === "drep1qyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqsz69txu6"
                  ? { drep_id: 7, drep_name: "Ada Lovelace" }
                  : {}),
              },
        ),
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
