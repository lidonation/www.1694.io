import { APIError, type DatabaseAdapterObj, type BaseDatabaseAdapter, type CountArgs, type FindArgs, type FindOneArgs, type SelectType, type Where } from 'payload';
import { databaseError, offchainConfig, sharedPool } from '../external-models/offchain';
import { countQuery, documentId, selectQuery, type ListArgs } from './query';
import { appModelsBySlug, type AppModel } from './registry';

const readOnlyMethods = [
  'create', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'upsert', 'createVersion', 'updateVersion',
  'deleteVersions', 'findVersions', 'countVersions', 'queryDrafts', 'findDistinct',
] as const;

const invalidValue = /^22/;

async function run<T>({ text, values }: { text: string; values: unknown[] }): Promise<T[]> {
  const config = offchainConfig();
  if (!config) throw new APIError('The app database is not configured for this deployment.', 503, undefined, true);
  try {
    return (await sharedPool(config).query(text, values)).rows as T[];
  } catch (error) {
    if (invalidValue.test(String((error as { code?: string }).code))) throw new APIError('Invalid filter value.', 400, undefined, true);
    const { message, status } = databaseError(error);
    throw new APIError(message, status, undefined, true);
  }
}

/** The columns a `select` asks for, or undefined for all of them. */
function selectedFields(model: AppModel, select: SelectType | undefined) {
  const entries = Object.entries(select ?? {});
  if (!entries.length) return undefined;
  const included = entries.filter(([, value]) => value).map(([name]) => name);
  if (included.length) return included;
  return model.columns.map(({ field }) => field).filter((field) => select?.[field] !== false);
}

async function rows(model: AppModel, args: ListArgs) {
  const found = await run<{ id: string[] }>(selectQuery(model, args));
  return found.map((row) => ({ ...row, id: documentId(row.id) }));
}

async function total(model: AppModel, where: Where | undefined) {
  const [row] = await run<{ total: number }>(countQuery(model, where));
  return row.total;
}

/** Payload reads a limit of 0 as "everything"; an app table can be too large to hold in memory. */
const maxRows = 1000;

async function find(model: AppModel, { where, sort, limit: requested, page = 1, select }: FindArgs) {
  const fields = selectedFields(model, select);
  const limit = Math.min(requested || maxRows, maxRows);
  const current = Math.max(1, page);
  const [docs, totalDocs] = await Promise.all([
    rows(model, { where, sort, limit, offset: limit * (current - 1), fields }),
    total(model, where),
  ]);
  const totalPages = Math.max(1, Math.ceil(totalDocs / limit));
  const hasPrevPage = current > 1;
  const hasNextPage = current < totalPages;
  return {
    docs, totalDocs, limit, totalPages, page: current,
    pagingCounter: limit * (current - 1) + 1, hasPrevPage, hasNextPage,
    prevPage: hasPrevPage ? current - 1 : null, nextPage: hasNextPage ? current + 1 : null,
  };
}

async function findOne(model: AppModel, { where, select }: FindOneArgs) {
  const [doc] = await rows(model, { where, limit: 1, fields: selectedFields(model, select) });
  return doc ?? null;
}

/**
 * Serves the app-model collections from the app database, read-only, and
 * leaves every other collection to the CMS's own adapter. App collections are
 * hidden from that adapter's schema, so migrations never create their tables.
 */
export function withAppModels(base: DatabaseAdapterObj): DatabaseAdapterObj {
  return {
    ...base,
    init: (args) => {
      const adapter = base.init(args) as BaseDatabaseAdapter;
      const methods = adapter as unknown as Record<string, (this: unknown, args: { collection: string }) => Promise<unknown>>;
      const route = (name: string, serve: (model: AppModel, args: never) => Promise<unknown>) => {
        const original = methods[name];
        methods[name] = function (input) {
          const model = appModelsBySlug.get(input.collection);
          return model ? serve(model, input as never) : original.call(this, input);
        };
      };
      route('find', find);
      route('findOne', findOne);
      route('count', async (model, { where }: CountArgs) => ({ totalDocs: await total(model, where) }));
      for (const name of readOnlyMethods)
        route(name, async () => { throw new APIError('App models are read-only.', 405, undefined, true); });

      const init = adapter.init;
      adapter.init = async function () {
        const payload = this.payload;
        const collections = payload.config.collections.filter(({ slug }) => !appModelsBySlug.has(slug));
        this.payload = Object.create(payload, { config: { value: { ...payload.config, collections } } });
        try {
          await init?.call(this);
        } finally {
          this.payload = payload;
        }
      };
      return adapter;
    },
  };
}
