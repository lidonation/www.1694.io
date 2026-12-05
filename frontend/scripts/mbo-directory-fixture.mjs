import { readFileSync } from 'node:fs';

// Test-only catalogue: never installed as runtime or production seed data.
const catalogue = JSON.parse(
  readFileSync(
    new URL(
      '../../backend/src/funding-groups/data/catalogue-v2.json',
      import.meta.url,
    ),
  ),
);
const entries = catalogue.groups.map((group) => {
  const cycles = catalogue.cycles.filter(
    (cycle) => cycle.groupSlug === group.slug,
  );
  return {
    ...group,
    cycles,
    defaultCycle: cycles.at(-1)?.slug ?? null,
    fundingSummary:
      group.fundingModel === 'not-applicable'
        ? {
            state: 'not-applicable',
            model: 'not-applicable',
            label: 'Not applicable',
            reason: group.fundingModelReason,
          }
        : {
            state: 'unavailable',
            model: group.fundingModel,
            label: 'Current cycle unavailable',
            reason: 'Dates not confirmed.',
            historical: null,
          },
  };
});
entries.push({
  ...entries.find((group) => group.slug === 'amaru'),
  slug: 'long-name-fixture',
  name: 'Gemeinschaft zur Weiterentwicklung dezentralisierter Entscheidungsfindungsverfahren',
  description:
    'Nur ein Testdatensatz: Diese außergewöhnlich ausführliche Beschreibung demonstriert den vollständigen Zeilenumbruch innerhalb der Verzeichniskarte ohne Auslassungszeichen oder horizontales Scrollen.',
  kindLabel: 'Gemeinschaft für dezentrale Entscheidungsfindungsverfahren',
  logo: null,
  relationships: [],
});
export const mboDirectoryFixture = {
  total: entries.length,
  count: entries.length,
  entries,
};

/** Opt-in shared-runner fixture; other specs retain their original responses. */
export function createMboDirectoryFixture(enabled = false) {
  return async (request, response, url) => {
    if (url.pathname === '/__mbo-directory' && request.method === 'POST') {
      let body = '';
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 1024) {
          response.writeHead(413).end();
          return true;
        }
      }
      try {
        const value = JSON.parse(body);
        if (typeof value.enabled !== 'boolean')
          throw new Error('Invalid fixture mode');
        enabled = value.enabled;
        response.writeHead(204).end();
      } catch {
        response.writeHead(400).end();
      }
      return true;
    }
    if (
      !enabled ||
      request.method !== 'GET' ||
      url.pathname !== '/funding-groups'
    )
      return false;
    response.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    });
    response.end(JSON.stringify(mboDirectoryFixture));
    return true;
  };
}
