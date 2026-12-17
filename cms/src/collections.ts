import { Forbidden, type CollectionConfig, type Field } from 'payload';
import { accountProvisioning, allow, deny, roles, staffRole } from './policy';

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
