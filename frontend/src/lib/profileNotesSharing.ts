export const notesSharing = ['everyone', 'delegators', 'myself'] as const;
export type NotesSharing = (typeof notesSharing)[number];

export function readNotesSharing(query: URLSearchParams): NotesSharing[] {
  if (!query.has('sharing')) return [...notesSharing];
  const values = query.getAll('sharing');
  return notesSharing.filter((value) => values.includes(value));
}

export function notesSharingQuery(values: readonly NotesSharing[]) {
  const query = new URLSearchParams();
  for (const sharing of notesSharing)
    if (values.includes(sharing)) query.append('sharing', sharing);
  if (query.size === 0) query.set('sharing', '');
  return query.toString();
}
