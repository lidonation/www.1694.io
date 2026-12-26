import { postgresAdapter } from '@payloadcms/db-postgres';
import { buildConfig } from 'payload';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteDisplay } from './site-display';
import { appSettingsEndpoints } from './app-settings';
import { externalModelEndpoints } from './external-models/endpoints';
import { withAppModels } from './app-models/adapter';
import { appCollections } from './app-models/collections';
import { workstreamsGlobal } from './workstreams/global';
import { editorialDrafts, operationsSettings, publications, runtimeConfigProposals, runtimeConfigRevisions, staff } from './collections';

const directory = path.dirname(fileURLToPath(import.meta.url));

export default buildConfig({
  // Each CMS origin serves only the admin, so it lives at the root.
  routes: { admin: '/' },
  admin: {
    user: staff.slug,
    importMap: { baseDir: directory, importMapFile: path.join(directory, 'app/(payload)/importMap.ts') },
    components: {
      afterNavLinks: ['/admin-settings/AppSettingsNav#AppSettingsNav', '/external-models/ExternalModelsNav#ExternalModelsNav'],
      views: {
        appSettings: { path: '/app-settings', Component: '/admin-settings/AppSettingsView#AppSettingsView' },
        externalModels: { path: '/external-models', Component: '/external-models/ExternalModelsView#ExternalModelsView' },
      },
    },
  },
  collections: [staff, editorialDrafts, publications, operationsSettings, runtimeConfigRevisions, runtimeConfigProposals, ...appCollections],
  endpoints: [...appSettingsEndpoints, ...externalModelEndpoints],
  globals: [workstreamsGlobal, siteDisplay],
  cookiePrefix: `1694-cms-${process.env.CMS_ENVIRONMENT ?? 'local'}`,
  db: withAppModels(postgresAdapter({
    pool: { connectionString: process.env.CMS_DATABASE_URL, connectionTimeoutMillis: 3000, statement_timeout: 5000 },
    migrationDir: path.join(directory, 'migrations'),
    push: false,
  })),
  graphQL: { disable: true },
  secret: process.env.PAYLOAD_SECRET ?? '',
  telemetry: false,
  typescript: { outputFile: path.join(directory, 'payload-types.ts') },
});
