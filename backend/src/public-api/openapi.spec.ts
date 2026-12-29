import { Validator } from '@seriousme/openapi-schema-validator';
import { describe, expect, it } from 'vitest';
import { openApiDocument } from './openapi';
import { PUBLIC_ROUTES } from './routes';
import { hasStakeAddress } from './stake-address';

const document = openApiDocument(PUBLIC_ROUTES);
const text = `${JSON.stringify(document, null, 2)}\n`;

describe('the OpenAPI file of /v1', () => {
  it('is the committed one (run `pnpm openapi` to update it)', async () => {
    await expect(text).toMatchFileSnapshot('./openapi.json');
  });

  it('is valid OpenAPI 3.1', async () => {
    const validator = new Validator();
    expect(await validator.validate(structuredClone(document))).toEqual({
      valid: true,
    });
    expect(validator.version).toBe('3.1');
  });

  it('has no stake address, and no field that takes or returns one', () => {
    expect(hasStakeAddress(text)).toBe(false);
    const names = [...text.matchAll(/"(\w+)": \{/g)].map(([, name]) => name);
    expect(names).toContain('withdrawalLovelace');
    expect(names.filter((name) => /stake|address/i.test(name))).toEqual([]);
  });

  it('has no field for private or personal data', () => {
    const names = (routes: typeof PUBLIC_ROUTES) =>
      [...JSON.stringify(openApiDocument(routes)).matchAll(/"(\w+)":\{/g)].map(
        ([, name]) => name,
      );
    expect(names(PUBLIC_ROUTES)).toContain('withdrawalLovelace');
    expect(
      names(PUBLIC_ROUTES).filter((name) =>
        /claim|dispute|comment|reaction|note$|wallet|email|contact|recipient|owner|voterName|draft/i.test(
          name,
        ),
      ),
    ).toEqual([]);
    // Votes on chain are public. Who voted in a poll or survey is not given.
    const offChain = PUBLIC_ROUTES.filter(
      ({ path }) => !/^\/v1\/(dreps|governance-actions)/.test(path),
    );
    expect(
      names(offChain).filter((name) => /voterId|credential/i.test(name)),
    ).toEqual([]);
  });

  it('says where a replaced record leads', () => {
    expect(document.paths['/v1/entities/{slug}'].get.responses).toHaveProperty(
      '307.headers.Location',
    );
  });

  it.each(PUBLIC_ROUTES.map((route) => [route.path, route] as const))(
    'gives an example of %s that its own schemas accept',
    (_, { params, query, output, example }) => {
      params.parse(example.params);
      query.parse(example.query);
      expect(output.parse(example.answer)).toEqual(example.answer);
    },
  );
});
