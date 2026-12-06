import catalogue from '../../backend/src/funding-groups/data/catalogue-v2.json' with { type: 'json' };

// Test-only GET /funding-groups/:slug answers in the #527 shape, built from the
// same catalogue as the directory fixture. Never a runtime or production seed:
// no entity pairing, own-work record or sample figure is invented here.
export function mboDetailFixture(slug) {
  const group = catalogue.groups.find((entry) => entry.slug === slug);
  if (!group) return undefined;
  const noRecipient = group.fundingRoles.recipient.status === 'none';
  const ownWorkCoverage = noRecipient
    ? 'This entry has an explicitly sourced no-recipient role; no own-work funding is asserted.'
    : 'Own-work coverage is incomplete: only imported proposal/award records with explicit sourced recipient attribution are included. Missing mappings are not zero funding. Canonical IDs are deduplicated; administration is not receipt. No totals are inferred.';
  return {
    identity: {
      slug: group.slug,
      name: group.name,
      kind: group.kind,
      kindLabel: group.kindLabel,
      identitySource: group.identitySource,
      variant: 'standalone',
      logo: group.logo,
      description: group.description,
      officialSite: {
        url: group.officialUrl,
        host: new URL(group.officialUrl).host,
      },
    },
    fundingRoles: group.fundingRoles,
    relationships: group.relationships,
    correction: { corrected: false, requestedCycle: null, cycle: null },
    process:
      group.fundingModel === 'not-applicable'
        ? { status: 'no-process', reason: group.fundingModelReason }
        : {
            status: 'read-failed',
            message: 'Not in this fixture.',
            retryable: true,
          },
    ownWork: {
      status: noRecipient ? 'not-applicable' : 'no-verified-records',
      records: [],
      coverage: ownWorkCoverage,
    },
    provenance: {
      sources: group.sources,
      evidence: group.evidence,
      coverage: [
        'Curated directory, not a complete inventory or endorsement. Source read dates are historical, not a claim of currentness.',
        'Relationships do not transfer cycles, money or permissions. Figures and mandate are read separately.',
        ownWorkCoverage,
      ],
    },
  };
}

/** Answers `/funding-groups/<slug>`; returns false for any other request. */
export function serveMboDetail(request, response, url) {
  const match = /^\/funding-groups\/([a-z0-9-]+)$/.exec(url.pathname);
  if (request.method !== 'GET' || !match) return false;
  const detail = mboDetailFixture(match[1]);
  response.writeHead(detail ? 200 : 404, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  response.end(
    JSON.stringify(
      detail ?? {
        code: 'unknown_group',
        message: `Unknown group: ${match[1]}`,
      },
    ),
  );
  return true;
}
