import { APIError, Forbidden, type Endpoint, type PayloadRequest } from 'payload';
import { highRisk, settingsDiff, type ChangeKind, type RevisionAudit, type SettingsProposal, type SettingsRevision, type SettingsState } from './app-settings-contract';
import { exportPromotion, importPromotion, productionEligible } from './app-settings-promotion';
import { settingsWrite } from './collections';
import { staffRole } from './policy';
import { runtimeNetwork } from './runtime-config';
import { runtimeSettings, validateRuntimeValues, type RuntimeNetwork, type RuntimeSettingValues } from './runtime-settings.contract';

type ProposalPayload = Omit<SettingsProposal, 'id' | 'basedOn' | 'createdAt'> & { values: RuntimeSettingValues };
const ok = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (message: string, status = 400): never => { throw new APIError(message, status, undefined, true); };

function operator(req: PayloadRequest) {
  if (staffRole(req.user) !== 'operator' || !req.user || !('email' in req.user)) throw new Forbidden(req.t);
  return req.user.email.trim().toLowerCase();
}

function scope() {
  return runtimeNetwork() ?? fail('Runtime settings are not enabled for this deployment.', 503);
}

async function revisions(req: PayloadRequest, limit: number) {
  const { docs } = await req.payload.find({ collection: 'runtime-config-revisions', overrideAccess: true, depth: 0, limit, sort: '-revision', req });
  if (docs[0] && docs[0].environment !== scope()) fail('Revision store belongs to a different scope.', 503);
  return docs;
}

const valuesOf = (doc?: { values: unknown }) => (doc?.values ?? {}) as RuntimeSettingValues;
const revisionView = ({ id, revision, environment, createdAt, reason, publishedBy, audit }: Awaited<ReturnType<typeof revisions>>[number]): SettingsRevision =>
  ({ id, revision, environment, createdAt, reason, publishedBy, audit: audit as RevisionAudit | null });

function proposalView(doc: { id: number; basedOn: number; proposal: unknown; createdAt: string }): SettingsProposal {
  const { values: _values, ...fields } = doc.proposal as ProposalPayload;
  return { ...fields, id: doc.id, basedOn: doc.basedOn, createdAt: doc.createdAt };
}

function promotionKey(network: RuntimeNetwork) {
  return network === 'preview' ? process.env.RUNTIME_CONFIG_PROMOTION_PRIVATE_KEY : process.env.RUNTIME_CONFIG_PROMOTION_PUBLIC_KEY;
}

async function propagation(environment: RuntimeNetwork): Promise<SettingsState['propagation']> {
  const url = process.env.RUNTIME_CONFIG_OBSERVER_URL;
  const token = process.env.RUNTIME_CONFIG_READ_TOKEN;
  if (!url || !token) return null;
  try {
    const response = await fetch(new URL('/runtime-config/observed', url), {
      headers: { Authorization: `Bearer ${token}` }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) return null;
    const observed = await response.json();
    if (observed.environment !== environment || !['env', 'fresh', 'stale', 'degraded'].includes(observed.status) ||
      !(observed.revision === null || Number.isSafeInteger(observed.revision)) ||
      !(observed.ageSeconds === null || Number.isSafeInteger(observed.ageSeconds))) return null;
    const effective: RuntimeSettingValues = {};
    for (const { id } of runtimeSettings) {
      const value = observed.effective?.[id];
      if (typeof value === 'boolean') effective[id] = value;
    }
    return { status: observed.status, revision: observed.revision, ageSeconds: observed.ageSeconds, effective };
  } catch {
    return null;
  }
}

async function read(req: PayloadRequest) {
  const actor = operator(req);
  const environment = scope();
  const history = await revisions(req, 50);
  const head = history[0]?.revision ?? 0;
  const { docs } = await req.payload.find({
    collection: 'runtime-config-proposals', overrideAccess: true, depth: 0, limit: 50, sort: '-createdAt', req,
    where: { and: [{ environment: { equals: environment } }, { basedOn: { equals: head } }] },
  });
  return ok({
    actor, environment, head, values: valuesOf(history[0]), history: history.map(revisionView), pending: docs.map(proposalView),
    propagation: await propagation(environment), promotionEnabled: !!promotionKey(environment),
  } satisfies SettingsState);
}

async function input(req: PayloadRequest) {
  if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' || !req.body) fail('Send a JSON request.');
  // Refuse oversized input even without Content-Length.
  const stream = req.body!.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const next = await stream.read();
    if (next.done) break;
    length += next.value.byteLength;
    if (length > 16_384) {
      await stream.cancel();
      fail('Request is too large.', 413);
    }
    chunks.push(next.value);
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch { /* use the same error for every malformed body */ }
  return fail('Invalid request.');
}

const positiveId = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : fail('Choose a valid proposal or revision.');

async function write(req: PayloadRequest) {
  const actor = operator(req);
  const environment = scope();
  const body = await input(req);
  if (body.scope !== environment) fail('Confirm the exact deployment scope.');
  const [current] = await revisions(req, 1);
  const head = current?.revision ?? 0;
  const before = valuesOf(current);
  const action = body.action;
  const trusted = { overrideAccess: true, depth: 0, req, context: { [settingsWrite]: true } } as const;

  if (action === 'publish') {
    const { docs: [proposal] } = await req.payload.find({
      collection: 'runtime-config-proposals', overrideAccess: true, depth: 0, limit: 1, req,
      where: { id: { equals: positiveId(body.id) } },
    });
    if (!proposal || proposal.environment !== environment || proposal.basedOn !== head) {
      return fail('This proposal is missing or stale. Reload and create a new proposal.', 409);
    }
    const { diff, values, kind, sourceRevision, reason, proposedBy, highRisk: needsApproval } = proposal.proposal as ProposalPayload;
    if (needsApproval && actor === proposedBy) fail('A different operator must approve and publish this proposal.', 403);
    const audit: RevisionAudit = { proposal: proposal.id, kind, proposedBy, proposedAt: proposal.createdAt, highRisk: needsApproval, sourceRevision, diff };
    try {
      const doc = await req.payload.create({ ...trusted, collection: 'runtime-config-revisions', data: {
        basedOn: head, values, reason, audit, promotedPreviewRevision: kind === 'promote' ? sourceRevision : null,
      } });
      return ok(revisionView(doc), 201);
    } catch (error) {
      // Payload may wrap the unique-index failure as a validation error. Read back
      // the head after its transaction has rolled back to distinguish contention.
      const { docs: [latest] } = await req.payload.find({
        collection: 'runtime-config-revisions', overrideAccess: true, depth: 0, limit: 1, sort: '-revision',
      });
      if ((latest?.revision ?? 0) !== head) fail('Another revision was published. Reload and review the current scope.', 409);
      throw error;
    }
  }

  if (action === 'export') {
    const key = promotionKey(environment);
    const audit = current?.audit as RevisionAudit | undefined;
    if (environment !== 'preview' || !key || !audit || body.revision !== head ||
      audit.diff.some(({ id }) => !productionEligible(id))) {
      return fail('Only the current published Preview change with production-eligible keys can be exported.');
    }
    return ok({ ticket: exportPromotion(head, audit.diff, key) });
  }

  if (body.basedOn !== head) fail('Another revision was published. Reload and reapply your changes.', 409);
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!reason || reason.length > 2000) fail('Enter a reason of 1–2,000 characters.');
  let values: RuntimeSettingValues;
  let sourceRevision: number | null = null;
  let kind: ChangeKind;
  if (action === 'edit') {
    const errors = validateRuntimeValues(body.values, environment);
    if (errors.length) fail(`Invalid settings: ${errors.join('; ')}`);
    values = body.values as RuntimeSettingValues;
    kind = action;
  } else if (action === 'restore') {
    sourceRevision = positiveId(body.revision);
    if (sourceRevision >= head) fail('Choose an earlier published revision.');
    const { docs: [original] } = await req.payload.find({
      collection: 'runtime-config-revisions', overrideAccess: true, depth: 0, limit: 1, req,
      where: { and: [{ revision: { equals: sourceRevision } }, { environment: { equals: environment } }] },
    });
    if (!original) fail('The revision does not exist in this scope.', 404);
    values = valuesOf(original);
    // The allowlist may have changed since that revision was published.
    const errors = validateRuntimeValues(values, environment);
    if (errors.length) fail(`Revision ${sourceRevision} cannot be restored: ${errors.join('; ')}`);
    kind = action;
  } else if (action === 'promote') {
    const key = promotionKey(environment);
    const received = environment === 'mainnet' && key ? importPromotion(body.ticket, before, key) : null;
    if (!received) return fail('A valid, unexpired, signed Preview change is required.');
    const prior = await req.payload.count({ collection: 'runtime-config-revisions', overrideAccess: true, req,
      where: { promotedPreviewRevision: { equals: received.sourceRevision } } });
    if (prior.totalDocs) fail('This Preview revision was already promoted.', 409);
    ({ values, sourceRevision } = received);
    kind = action;
  } else {
    return fail('Unknown App settings action.');
  }
  const diff = settingsDiff(before, values);
  if (!diff.length && head !== 0) fail('No changes to propose.');
  const proposal = { diff, kind, sourceRevision, reason, proposedBy: actor, highRisk: kind === 'promote' || highRisk(diff), values };
  const doc = await req.payload.create({ ...trusted, collection: 'runtime-config-proposals', data: { basedOn: head, environment, proposal } });
  return ok(proposalView(doc), 201);
}

export const appSettingsEndpoints: Endpoint[] = [
  { path: '/app-settings', method: 'get', handler: read },
  { path: '/app-settings', method: 'post', handler: write },
];
