import { APIError, Forbidden, type CollectionConfig, type Field, type PayloadRequest } from 'payload';
import { accountProvisioning, allow, deny, roles, staffRole } from './policy';
import { runtimeNetwork } from './runtime-config';
import { validateRuntimeValues } from './runtime-settings.contract';

// The Local API context is process-local; HTTP clients cannot supply this symbol.
export const settingsWrite = Symbol('trusted settings workflow');
function requireSettingsWrite(req: PayloadRequest) {
  if ((req.context as Record<symbol, unknown>)[settingsWrite] !== true || staffRole(req.user) !== 'operator') throw new Forbidden(req.t);
}

export const runtimeConfigProposals: CollectionConfig = {
  slug: 'runtime-config-proposals',
  lockDocuments: false,
  admin: { hidden: true },
  access: { read: deny, create: deny, update: deny, delete: deny },
  fields: [
    { name: 'basedOn', type: 'number', required: true, min: 0, index: true },
    { name: 'environment', type: 'text', required: true },
    { name: 'proposal', type: 'json', required: true },
  ],
  hooks: { beforeChange: [({ data, operation, req }) => {
    if (operation !== 'create') throw new Forbidden(req.t);
    requireSettingsWrite(req);
    return data;
  }] },
};

const closedAuthPaths = ['/register-first-user', '/forgot-password', '/reset-password'] as const;

export const staff: CollectionConfig = {
  slug: 'staff',
  lockDocuments: false,
  auth: { maxLoginAttempts: 5, lockTime: 600_000, tokenExpiration: 3600, cookies: { sameSite: 'Strict' } },
  admin: { hidden: true },
  access: {
    admin: ({ req }) => staffRole(req.user) !== undefined,
    create: deny,
    update: deny,
    unlock: deny,
    delete: deny,
    read: ({ req }) => staffRole(req.user) && req.user ? { id: { equals: req.user.id } } : false,
  },
  endpoints: closedAuthPaths.map((path) => ({
    method: 'post', path, handler: () => new Response(null, { status: 403 }),
  })),
  hooks: {
    beforeChange: [({ data, req }) => {
      // Payload's first-user bootstrap uses overrideAccess. Only the local CLI
      // can carry this process-local symbol; an HTTP request can't supply it.
      if ((req.context as Record<symbol, unknown>)[accountProvisioning] !== true) throw new Forbidden(req.t);
      return data;
    }],
  },
  fields: [{ name: 'role', type: 'select', required: true, options: [...roles] }],
};

const content = (): Field[] => [
  { name: 'slug', type: 'text', required: true, unique: true, maxLength: 100,
    validate: (value: string | null | undefined) => !!value && value.length <= 100 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) || 'Use a lowercase hyphen-separated slug.' },
  { name: 'title', type: 'text', required: true, maxLength: 200 },
  { name: 'body', type: 'textarea', required: true, maxLength: 16000 },
  { name: 'editorialNote', type: 'textarea', maxLength: 2000 },
];

export const editorialDrafts: CollectionConfig = {
  slug: 'editorial-drafts',
  lockDocuments: false,
  admin: { useAsTitle: 'title' },
  access: { read: allow('editor', 'publisher'), readVersions: allow('editor', 'publisher'), create: allow('editor'), update: allow('editor'), delete: allow('editor') },
  fields: content(),
  versions: { maxPerDoc: 50 },
};

export const publications: CollectionConfig = {
  slug: 'publications',
  lockDocuments: false,
  admin: { useAsTitle: 'title' },
  access: { read: allow('editor', 'publisher'), readVersions: allow('publisher'), create: allow('publisher'), update: allow('publisher'), delete: allow('publisher') },
  fields: content(),
  versions: { maxPerDoc: 50 },
};

export const operationsSettings: CollectionConfig = {
  slug: 'operations-settings',
  lockDocuments: false,
  access: { read: allow('operator'), readVersions: allow('operator'), create: allow('operator'), update: allow('operator'), delete: allow('operator') },
  fields: [{ name: 'handoffNote', type: 'textarea', required: true, maxLength: 2000 }],
  versions: { maxPerDoc: 50 },
};

/**
 * Append-only runtime settings revisions (#727). An operator publishes a whole
 * override map based on the current revision; the number is assigned here and
 * is unique, so a concurrent or stale publish is rejected instead of merged.
 * Rollback publishes a new revision with an earlier revision's values.
 */
export const runtimeConfigRevisions: CollectionConfig = {
  slug: 'runtime-config-revisions',
  lockDocuments: false,
  admin: { hidden: true },
  access: { read: allow('operator'), create: deny, update: deny, delete: deny },
  fields: [
    { name: 'revision', type: 'number', unique: true, index: true, admin: { readOnly: true } },
    { name: 'basedOn', type: 'number', required: true, min: 0,
      admin: { description: 'The revision these values were edited from. Publishing fails if it is no longer current.' } },
    { name: 'environment', type: 'text', admin: { readOnly: true } },
    { name: 'reason', type: 'textarea', required: true, maxLength: 2000 },
    { name: 'values', type: 'json', required: true,
      admin: { description: 'Overrides keyed by allowlisted setting id. Omit a setting to inherit its deployment value.' } },
    { name: 'publishedBy', type: 'text', admin: { readOnly: true } },
    { name: 'audit', type: 'json' },
    { name: 'promotedPreviewRevision', type: 'number', unique: true },
  ],
  hooks: {
    beforeChange: [async ({ data, operation, req }) => {
      if (operation !== 'create') throw new Forbidden(req.t);
      requireSettingsWrite(req);
      const network = runtimeNetwork();
      if (!network) throw new APIError('Runtime settings are not enabled in this environment.', 400, undefined, true);
      if (typeof data.reason !== 'string' || data.reason.trim() === '')
        throw new APIError('Give a reason for this revision.', 400, undefined, true);
      const errors = validateRuntimeValues(data.values, network);
      if (errors.length > 0) throw new APIError(`Invalid settings: ${errors.join('; ')}`, 400, undefined, true);
      const { docs: [latest] } = await req.payload.find({
        collection: 'runtime-config-revisions', overrideAccess: true, depth: 0, limit: 1, sort: '-revision', req,
        select: { revision: true },
      });
      const current = typeof latest?.revision === 'number' ? latest.revision : 0;
      if (data.basedOn !== current)
        throw new APIError(`Revision ${current} is current; reload and reapply your change.`, 409, undefined, true);
      return {
        ...data,
        revision: current + 1,
        environment: network,
        publishedBy: req.user && 'email' in req.user ? String(req.user.email) : null,
      };
    }],
  },
};
