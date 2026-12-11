import type {
  ProfileNoteCard,
  ProfileNotesPage,
} from '@/services/requests/getProfileNotes';

const reactions = { like: 1, thumbsup: 2, thumbsdown: 0, rocket: 3 };
export const longTag = 'governance'.repeat(6);

export function noteCard(id: number): ProfileNoteCard {
  return {
    id,
    title: `Note ${id}`,
    excerpt: 'A plain-language explanation of the vote.',
    createdAt: '2026-10-03T00:00:00.000Z',
    editedAt: null,
    sharing: 'everyone',
    tags: ['budget'],
    fileCount: 0,
    linkCount: 0,
    reactions,
    responseCount: 0,
  };
}

export function notesPage(
  newest: number,
  length: number,
  nextCursor: string | null,
  total = 23,
): ProfileNotesPage {
  return {
    notes: Array.from({ length }, (_, i) => noteCard(newest - i)),
    nextCursor,
    reader: 'anonymous',
    filteredTotal: total,
    numbers: {
      total,
      months: ['05', '06', '07', '08', '09', '10'].map((month) => ({
        month: `2026-${month}`,
        count: month === '10' ? total : 0,
      })),
      reactions,
      reactionCount: 29,
      responseCount: 30,
      notesWithResponses: 11,
      averageResponses: 1.3,
      tags: [{ tag: longTag, count: 8 }],
    },
  };
}
