/** The parts of the OpenAPI document that this page reads. */
export type ApiParameter = {
  name: string;
  in: 'path' | 'query';
  required?: boolean;
  schema?: { enum?: string[]; default?: unknown };
};

type ApiOperation = {
  parameters?: ApiParameter[];
  responses?: Record<string, { content?: unknown }>;
} & Record<string, unknown>;

export type ApiSpec = {
  info: Record<string, unknown>;
  paths: Record<string, { get?: ApiOperation }>;
} & Record<string, unknown>;

/** What "Try it" needs to know about one endpoint. */
export type TryItTarget = { path: string; parameters: ApiParameter[] };

/** An extension of ours in the document, which Scalar shows with our own part. */
export const TRY_IT = 'x-site-try-it';

/** Every error has the shape that the introduction explains, so say it once. */
const withoutErrorFields = (responses: ApiOperation['responses'] = {}) =>
  Object.fromEntries(
    Object.entries(responses).map(([status, response]) => {
      if (status.startsWith('2')) return [status, response];
      const { content: _, ...rest } = response;
      return [status, rest];
    }),
  );

/**
 * The document as Scalar shows it: calls go to `base`, every endpoint can be
 * tried, and our own introduction stands in for the general description.
 */
export function readerSpec(spec: ApiSpec, base: string): ApiSpec {
  return {
    ...spec,
    info: { ...spec.info, description: '' },
    servers: [{ url: base }],
    paths: Object.fromEntries(
      Object.entries(spec.paths).map(([path, { get, ...item }]) => [
        path,
        {
          ...item,
          ...(get && {
            get: {
              ...get,
              responses: withoutErrorFields(get.responses),
              [TRY_IT]: {
                path,
                parameters: get.parameters ?? [],
              } satisfies TryItTarget,
            },
          }),
        },
      ]),
    ),
  };
}

/** The address to call. An empty field is left out, so the API's default applies. */
export function requestUrl(
  base: string,
  { path, parameters }: TryItTarget,
  values: Record<string, string>,
): string {
  const query = new URLSearchParams();
  let pathname = path;
  for (const parameter of parameters) {
    const value = values[parameter.name]?.trim() ?? '';
    if (parameter.in === 'path')
      pathname = pathname.replace(
        `{${parameter.name}}`,
        // The document writes the `#` of an ID as `%23`, so do not encode that again.
        encodeURIComponent(value.replaceAll('%23', '#')),
      );
    else if (value) query.set(parameter.name, value);
  }
  return `${base}${pathname}${query.size ? `?${query}` : ''}`;
}

/** What is left in each window, from `"burst";r=19;t=10, "day";r=…`. */
export function requestsLeft(header: string | null): number | null {
  const left = [...(header ?? '').matchAll(/;r=(\d+)/g)].map(([, r]) =>
    Number(r),
  );
  return left.length > 0 ? Math.min(...left) : null;
}
