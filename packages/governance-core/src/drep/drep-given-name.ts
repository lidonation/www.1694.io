/** A DRep document's givenName, plain or JSON-LD `@value`; null when blank. */
export function drepGivenName(document: unknown): string | null {
  const body = (document as { body?: { givenName?: unknown } } | null)?.body;
  const given = body?.givenName;
  const text =
    typeof given === 'string'
      ? given
      : (given as { '@value'?: unknown } | null | undefined)?.['@value'];
  return typeof text === 'string' && text.trim() ? text.trim() : null;
}
