import { z } from 'zod';
import { drepNameShape, oneLine, pageUrlSchema } from './fields';
import { siteSearches, type SearchHit } from './search';
import { defineTool, MAX_RESULT_CHARACTERS } from './tool';
import { ToolError } from './tool-error';

const MAX_HITS = 10;
const modelSchema = z.enum(siteSearches.map(({ model }) => model));

const groupSchema = z.object({
  model: modelSchema,
  total: z.int().optional().describe('All matches, when known.'),
  more: z
    .boolean()
    .optional()
    .describe('True when there are matches that are not listed here.'),
  scope: z
    .string()
    .optional()
    .describe('The only part of this model that was searched.'),
  hits: z
    .array(
      z.object({
        title: z.string().nullable().describe('Null when it has no name.'),
        verified: drepNameShape.verified,
        url: pageUrlSchema,
      }),
    )
    .optional(),
  error: z
    .string()
    .optional()
    .describe('Why this model could not be searched. It may have matches.'),
});

const segments = (address: string) => address.slice(1).split('/');

export const search = defineTool({
  name: 'search',
  description:
    'Finds Cardano governance records on 1694.io by name: DReps, governance actions, budget proposals, surveys, treasury-funded entities, and member-based organisations (MBOs) and groups. Gives a few matches per model, with links. Name one model to get more of its matches. A DRep can also be found by its ID.',
  annotations: { readOnly: true, untrustedContent: true },
  input: z.object({
    query: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .describe('A name, or part of one.'),
    model: modelSchema
      .optional()
      .describe('Search only this model. Leave out to search all.'),
  }),
  output: z.object({ url: pageUrlSchema, results: z.array(groupSchema) }),
  async read({ query, model }, api) {
    const results = await Promise.all(
      siteSearches
        .filter((one) => !model || one.model === model)
        .map(async (one) => {
          const { model, pages } = one;
          try {
            return { model, pages, found: await one.read(query, api) };
          } catch (error) {
            if (!(error instanceof ToolError)) throw error;
            return { model, pages, error };
          }
        }),
    );
    if (results[0].error && results.every(({ error }) => error))
      throw results[0].error;
    return results;
  },
  project(results, { input, pageUrl }) {
    const only = siteSearches.find(({ model }) => model === input.model);
    const listed = (pages: string, { path, name, verified }: SearchHit) => ({
      title: name && oneLine(name, 80),
      ...(verified === false && { verified }),
      url: pageUrl(...segments(pages), ...path),
    });
    const groups = results.map(({ model, pages, found, error }) => {
      const group: z.input<typeof groupSchema> = { model };
      if (!found) return { group: { ...group, error: error.message } };
      const { total, scope } = found;
      if (total !== undefined) group.total = total;
      if (scope) group.scope = oneLine(scope, 80);
      // Assumed until the end, so there is always room to say it.
      group.more = true;
      const hits: ReturnType<typeof listed>[] = [];
      group.hits = hits;
      return { group, hits, found, pages };
    });
    const result = {
      url: pageUrl(...(only ? segments(only.list) : [])),
      results: groups.map(({ group }) => group),
    };
    // One more match of each model in turn, for as long as the result has room.
    const full = new Set<string>();
    for (let next = 0; next < MAX_HITS; next += 1)
      for (const { group, hits, found, pages } of groups) {
        const hit = found?.hits[next];
        if (!hit || full.has(group.model)) continue;
        hits.push(listed(pages, hit));
        if (JSON.stringify(result).length <= MAX_RESULT_CHARACTERS) continue;
        hits.pop();
        full.add(group.model);
      }
    for (const { group, hits, found } of groups) {
      if (!found || found.more) continue;
      if (Math.max(found.total ?? 0, found.hits.length) <= hits.length)
        delete group.more;
    }
    return result;
  },
});
