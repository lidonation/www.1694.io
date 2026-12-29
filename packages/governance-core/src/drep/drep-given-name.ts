/** A text of a DRep's document, plain or JSON-LD `@value`; null when blank. */
export function drepDocumentText(value: unknown): string | null {
  const text =
    typeof value === 'string'
      ? value
      : (value as { '@value'?: unknown } | null | undefined)?.['@value'];
  return typeof text === 'string' && text.trim() ? text.trim() : null;
}

/** A DRep document's givenName; null when blank. */
export function drepGivenName(document: unknown): string | null {
  const body = (document as { body?: { givenName?: unknown } } | null)?.body;
  return drepDocumentText(body?.givenName);
}
