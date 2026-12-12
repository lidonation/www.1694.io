import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { startEntityProfileFixture } from './entity-profile-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

/**
 * The details API of #514 with state, in front of the profile fixture: a
 * claimed kijani-labs managed by the session, immediate description and links,
 * a name, logo or website held until a reviewer approves it, and the reviewer
 * queue. The public profile is re-read from this state on every request, so a
 * server-rendered page shows what the API would publish.
 */
async function startEditDetailsFixture({ port, profilePort, archivePort }) {
  const base = await startEntityProfileFixture({
    port: profilePort,
    archivePort,
  });
  const published = {
    name: 'Kijani Labs',
    website: 'https://kijanilabs.example',
  };
  let changes = [];
  const claim = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    state: 'approved',
    email: 'private@example.test',
    submittedAt: '2026-12-01T00:00:00+00:00',
    reviewStartedAt: '2026-12-02T00:00:00+00:00',
    decidedAt: '2026-12-03T00:00:00+00:00',
    reason: null,
  };
  const reviewed = new Set(['name', 'logo', 'website']);
  const send = (request, response, status, body) => {
    response.writeHead(status, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': request.headers.origin ?? '*',
      'Access-Control-Allow-Credentials': 'true',
      'Cache-Control': 'no-store',
    });
    response.end(body === undefined ? '' : JSON.stringify(body));
  };
  const read = async (request) => {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    return JSON.parse(raw || '{}');
  };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, `http://127.0.0.1:${port}`);
    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'Access-Control-Allow-Origin': request.headers.origin ?? '*',
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Methods': 'GET,PATCH,POST',
        'Access-Control-Allow-Headers': 'Content-Type,Accept',
      });
      return response.end();
    }
    if (url.pathname === '/entities/kijani-labs') {
      const profile = await (
        await fetch(`${base.origin}${url.pathname}`)
      ).json();
      const sourced = (value) => ({
        value,
        source: 'entity',
        recordedOn: '2026-12-05',
      });
      profile.identity.name = {
        ...profile.identity.name,
        value: published.name,
      };
      profile.identity.status = {
        ...profile.identity.status,
        value: 'claimed',
      };
      if (published.description)
        profile.identity.description = sourced(published.description);
      return send(request, response, 200, profile);
    }
    if (url.pathname === '/entities/kijani-labs/me')
      // The full manager answer (#620): without managers it fails closed.
      return send(request, response, 200, {
        state: 'manager',
        claimPending: false,
        claim,
        managers: [
          { name: 'Ama', role: 'Director', since: claim.decidedAt, you: true },
        ],
        claimWaitingSince: null,
        secondManager: null,
      });
    if (url.pathname === '/entities/kijani-labs/details') {
      if (request.method === 'PATCH') {
        const input = await read(request);
        for (const [field, value] of Object.entries(input)) {
          if (!reviewed.has(field)) {
            published[field] = value;
            continue;
          }
          changes = changes.map((c) =>
            c.field === field && c.state === 'pending'
              ? { ...c, state: 'superseded' }
              : c,
          );
          changes.unshift({
            id: randomUUID(),
            entityId: 'ent_kijani',
            field,
            oldValue: published[field] ?? null,
            newValue: value,
            submittedAt: new Date().toISOString(),
            state: 'pending',
            decidedAt: null,
            reason: null,
          });
        }
        return send(request, response, 200, { saved: true });
      }
      return send(request, response, 200, {
        published: Object.entries(published).map(([field, value]) => ({
          field,
          value,
          source: 'entity',
          recordedOn: '2026-12-05',
        })),
        changes,
      });
    }
    if (url.pathname === '/entity-review/details') {
      // One item per entity, as the review API answers (spec 18 section 5.3).
      const pending = changes.filter((c) => c.state === 'pending');
      const data = pending.length
        ? [
            {
              entity: {
                id: 'ent_kijani',
                slug: 'kijani-labs',
                name: published.name,
                kind: 'company',
                initials: 'KL',
                logo: null,
                managers: 1,
                domain: null,
              },
              checkedDomains: [],
              submittedAt: pending[0].submittedAt,
              changes: pending,
            },
          ]
        : [];
      return send(request, response, 200, {
        data,
        totalItems: data.length,
        totalChanges: pending.length,
        currentPage: 1,
        itemsPerPage: 24,
        totalPages: data.length ? 1 : 0,
      });
    }
    if (url.pathname === '/entity-review/queues') {
      const waiting = changes.some((c) => c.state === 'pending') ? 1 : 0;
      return send(request, response, 200, {
        claims: 0,
        disputes: 0,
        changes: waiting,
        total: waiting,
      });
    }
    // Every decision on the entity's changes, together or not at all.
    if (
      url.pathname === '/entity-review/details/entities/ent_kijani/decisions' &&
      request.method === 'POST'
    ) {
      const input = await read(request);
      const decided = input.changes.map((d) => [
        d,
        changes.find((c) => c.id === d.id && c.state === 'pending'),
      ]);
      if (decided.some(([, change]) => !change))
        return send(request, response, 409, {});
      for (const [d, change] of decided) {
        change.state = d.decision === 'approve' ? 'approved' : 'declined';
        change.decidedAt = new Date().toISOString();
        if (d.decision === 'approve') published[change.field] = change.newValue;
        else change.reason = d.reason;
      }
      return send(request, response, 200, { decided: decided.length });
    }
    const upstream = await fetch(base.origin + url.pathname + url.search, {
      method: request.method,
      headers: { Accept: 'application/json' },
    });
    response.writeHead(upstream.status, {
      'Content-Type':
        upstream.headers.get('content-type') ?? 'application/json',
      'Access-Control-Allow-Origin': '*',
    });
    response.end(Buffer.from(await upstream.arrayBuffer()));
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: `http://127.0.0.1:${port}`,
    close: async () => {
      server.close();
      await base.close();
    },
  };
}

const api = await startEditDetailsFixture({
  port: 19680,
  profilePort: 19682,
  archivePort: 19683,
});
try {
  await runProductionCypress({
    port: 19681,
    label: 'Entity edit details',
    backendUrl: api.origin,
    env: { NEXT_PUBLIC_BASE_URL_API: api.origin },
    readyPath: '/en/cardano-treasury-funded-entities/kijani-labs/edit',
    specs: ['cypress/e2e/Entities/editDetails.cy.ts'],
  });
} finally {
  await api.close();
}
