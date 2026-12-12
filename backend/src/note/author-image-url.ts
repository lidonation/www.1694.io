const IMAGE_PROTOCOLS = ['http:', 'https:', 'ipfs:'];

/** Metadata-supplied author picture, or null for the shared avatar fallback. */
export function authorImageUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return IMAGE_PROTOCOLS.includes(url.protocol) &&
      !url.username &&
      !url.password
      ? value
      : null;
  } catch {
    return null;
  }
}
