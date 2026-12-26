/** One tag each, matched as the figures match them: spacing and case. */
export function displayTags(tags: string[]) {
  const seen = new Map<string, string>();
  for (const raw of tags) {
    const tag = raw.replace(/\s+/g, ' ').trim();
    const key = tag.toLowerCase();
    if (tag && !seen.has(key)) seen.set(key, tag);
  }
  return [...seen.values()];
}

/**
 * The edit date to show beside `shownAt`, or null when there is none. Sharing a
 * saved draft also counts as an edit to the API, at the moment it is published
 * or just before, but no reader saw an earlier version.
 */
export function editedAfter(shownAt: string, editedAt: string | null) {
  return editedAt && Date.parse(editedAt) > Date.parse(shownAt)
    ? editedAt
    : null;
}
