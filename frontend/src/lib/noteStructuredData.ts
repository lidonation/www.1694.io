import {
  notePublishedAt,
  type ReadableNote,
} from '@/services/requests/getNoteDetail';
import { drepNodeId } from './drepStructuredData';
import { displayTags, editedAfter } from './noteDisplay';
import { profileLookupId } from './profileRoute';
import { profileTabPath } from './profileTabs';
import { publicOrigin } from './publicMetadata';
import type { GraphNode } from './webpageStructuredData';

/**
 * One `@id` per note, the same in every language and for every form of its
 * author's DRep ID. Null when the author is not a DRep.
 */
export function noteNodeId(authorId: string, noteId: number): string | null {
  const id = drepNodeId(authorId) && profileLookupId(authorId);
  return id && `${publicOrigin()}${profileTabPath(id, 'notes')}/${noteId}#note`;
}

/**
 * The article a public note is, or null for a note that not everyone may read:
 * its title and dates must never reach the page source.
 */
export function noteSubject(
  note: ReadableNote,
  authorId: string,
): GraphNode | null {
  if (note.visibility !== 'everyone') return null;
  const id = noteNodeId(authorId, note.id);
  if (!id) return null;
  const publishedAt = notePublishedAt(note);
  return {
    '@type': 'Article',
    '@id': id,
    headline: note.title,
    author: { '@id': drepNodeId(authorId) },
    datePublished: publishedAt,
    dateModified: editedAfter(publishedAt, note.editedAt),
    inLanguage: note.language,
    keywords: displayTags(note.tag),
  };
}
