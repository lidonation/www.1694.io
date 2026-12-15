import catalogue from '../../backend/src/funding-groups/data/catalogue-v2.json' with { type: 'json' };

// Test-only GET /funding-groups/:slug answers in the #527 shape, built from the
// same catalogue as the directory fixture. Never a runtime or production seed:
// no entity pairing, own-work record or sample figure is invented here.
// Mirrors the API's publication and selection rules (#527) for the catalogue's
// published cycles; deferred research cycles never appear.
function processFixture(group, requested) {
  if (group.fundingModel === 'not-applicable')
    return { status: 'no-process', reason: group.fundingModelReason };
  const cycles = catalogue.cycles
    .filter((cycle) => cycle.groupSlug === group.slug)
    .sort((a, b) => b.position - a.position)
    .map((cycle) => ({
      slug: cycle.slug,
      label: cycle.label,
      position: cycle.position,
      state: cycle.state,
      stale: cycle.stale,
      pollThreshold: cycle.pollThreshold,
      startDate: cycle.startDate,
      endDate: cycle.endDate,
      dateMeaning: cycle.dateMeaning,
      steps: [...cycle.steps].sort((a, b) => a.position - b.position),
      sources: cycle.sources,
      evidence: cycle.evidence,
      hasRecords: cycle.actions.length > 0,
    }));
  const defaultCycle = cycles.find((cycle) => cycle.hasRecords)?.slug ?? null;
  const selectedCycle = cycles.some((cycle) => cycle.slug === requested)
    ? requested
    : defaultCycle;
  const params = new URLSearchParams({ group: group.slug });
  if (selectedCycle) params.set('cycle', selectedCycle);
  return {
    status: selectedCycle ? 'published' : 'dates-unconfirmed',
    fundingModel: group.fundingModel,
    mechanism: group.mechanism,
    cycles,
    defaultCycle,
    selectedCycle,
    budgetRecords: `/cardano-governance-proposals?${params}`,
    participation: group.participation,
  };
}

export function mboDetailFixture(slug, requestedCycle) {
  const group = catalogue.groups.find((entry) => entry.slug === slug);
  if (!group) return undefined;
  const fundingProcess = processFixture(group, requestedCycle);
  const selected = fundingProcess.selectedCycle ?? null;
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
    reportedFigures: group.reportedFigures.filter(
      ({ mark }) => mark === 'reported',
    ),
    correction: {
      corrected: requestedCycle !== undefined && requestedCycle !== selected,
      requestedCycle: requestedCycle ?? null,
      cycle: selected,
    },
    process: fundingProcess,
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
  const detail = mboDetailFixture(
    match[1],
    url.searchParams.get('cycle') ?? undefined,
  );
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
