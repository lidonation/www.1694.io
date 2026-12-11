import type {
  GlobalNotesList,
  ReadableGlobalNotes,
} from './globalNotes.contract';

export async function loadGlobalNotes(
  target: number,
  read: (page: number) => Promise<ReadableGlobalNotes>,
): Promise<GlobalNotesList> {
  const first = await read(1);
  const list: GlobalNotesList = { ...first, loadedPages: 1 };
  const ids = new Set(first.notes.map(({ id }) => id));
  const end = Math.min(Math.max(1, target), Math.max(1, first.totalPages));
  for (let page = 2; page <= end; page++) {
    const next = await read(page);
    if (
      next.page !== page ||
      next.total !== first.total ||
      next.totalPages !== first.totalPages ||
      next.readerScope !== first.readerScope ||
      next.delegationCheckFailed !== first.delegationCheckFailed ||
      next.notes.some(({ id }) => ids.has(id))
    )
      throw new Error('Notes changed during paging');
    for (const note of next.notes) ids.add(note.id);
    list.notes = [...list.notes, ...next.notes];
    list.loadedPages = page;
    list.hasMore = next.hasMore;
    list.nextCursor = next.nextCursor;
  }
  return list;
}
