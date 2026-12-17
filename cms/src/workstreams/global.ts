import { APIError, Forbidden, type GlobalConfig } from 'payload';
import { allow, staffRole } from '../policy';
import { parseContent, workstreamsSlug } from './content';

export const workstreamsGlobal: GlobalConfig = {
  slug: workstreamsSlug,
  label: 'CIP-1694 Workstreams',
  lockDocuments: false,
  admin: { preview: () => '/workstreams/preview' },
  access: {
    read: allow('editor', 'publisher'),
    update: allow('editor', 'publisher'),
    readVersions: ({ req }) => staffRole(req.user) === 'publisher'
      ? { 'version._status': { equals: 'published' } }
      : false,
  },
  versions: { drafts: true, max: 50 },
  fields: [{
    name: 'content', type: 'json', required: true,
    admin: { description: 'English source content. Save a draft before opening Preview. Carrier slugs and existing inline attributions are read-only; only publishers can publish or restore.' },
  }],
  hooks: {
    beforeOperation: [({ operation, args, req }) => {
      const role = staffRole(req.user);
      if (operation === 'restoreVersion') {
        if (role !== 'publisher' || args.draft) throw new Forbidden(req.t);
      }
      if (operation !== 'update') return;
      if (role !== 'editor' && role !== 'publisher') throw new Forbidden(req.t);
      if (args.draft) {
        if (args.data._status === 'published' || args.unpublishAllLocales) throw new Forbidden(req.t);
      } else if (role !== 'publisher' || args.data._status !== 'published' || args.unpublishAllLocales) {
        throw new Forbidden(req.t);
      }
    }],
    beforeChange: [({ data }) => {
      try {
        return { ...data, content: parseContent(data.content) };
      } catch (error) {
        throw new APIError(error instanceof Error ? error.message : 'Invalid workstreams content.', 400, undefined, true);
      }
    }],
  },
};
