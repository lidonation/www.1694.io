'use client';
import { useEffect, useState, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import SingleNote from './SingleNote';
import NotesPageHeader from './NotesPageHeader';
import { CircularProgress, List, Skeleton } from '@mui/material';
import { useGetNotesQuery } from '@/hooks/useGetNotesQuery';
import { usePagedScroll } from '@/hooks/usePagedScroll';
import { useWallet } from '@/context/globalContext';
import { isJsonEqual } from '@/lib/isJsonEqual';
const LoaderComponent = () => {
  return Array.from({ length: 4 }).map((_, index) => (
    <div
      className="flex flex-col gap-1 rounded-xl bg-white/70 p-5 shadow-md"
      key={index}
    >
      <Skeleton variant="text" width={150} />
      <Skeleton variant="text" height={100} />
      <Skeleton variant="text" />
      <Skeleton variant="text" />
    </div>
  ));
};

function NotesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    wallet: { stakeKeyBech32, isConnected },
  } = useWallet();
  const [dominantNoteId, setDominantNoteId] = useState<number | undefined>(
    undefined,
  );
  const [currentNoteId, setCurrentNoteId] = useState<number | undefined>(() => {
    const urlNote = searchParams.get('note');
    return urlNote ? Number(urlNote) : undefined;
  });
  const [request, setRequest] = useState<'before' | 'after'>('before');
  const prevScrollTop = useRef(0);
  const lastDominantCheck = useRef(0);
  const [scrollDirection, setScrollDirection] = useState(null);
  const [allNotes, setAllNotes] = useState<any[]>([]);
  const [isPreviousDataUp, setIsPreviousDataUp] = useState(false);
  const [isPreviousDataDown, setIsPreviousDataDown] = useState(false);
  const [lastBatchUp, setlastBatchUp] = useState([]);
  const [lastBatchDown, setlastBatchDown] = useState([]);
  const noteRefs = useRef<{ [key: number]: HTMLDivElement | null }>({});
  const [hasMoreBelow, setHasMoreBelow] = useState(true);
  const [hasMoreAbove, setHasMoreAbove] = useState(true);
  const { Notes, isNotesLoading, isNotesFetching } = useGetNotesQuery({
    currentNote: currentNoteId,
    request: request,
  });

  const updateURL = (noteId?: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (noteId) params.set('note', noteId);
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  // Merge each new batch once, during render (placeholder data keeps the same
  // reference while the next batch loads, so a batch is never merged twice).
  const [mergedBatch, setMergedBatch] = useState(null);
  if (Notes && Notes !== mergedBatch) {
    setMergedBatch(Notes);
    setAllNotes((prevNotes) => {
      // Unique notes by note_id, most recent (highest id) first.
      const uniqueNotesMap = new Map(
        [...prevNotes, ...Notes].map((note) => [note.note_id, note]),
      );
      return Array.from(uniqueNotesMap.values()).sort(
        (a, b) => b.note_id - a.note_id,
      );
    });
    if (scrollDirection === 'down') {
      setlastBatchDown(Notes);
      setIsPreviousDataDown(isJsonEqual(Notes, lastBatchDown));
      setHasMoreBelow(Notes.length > 1);
    } else if (scrollDirection === 'up') {
      setlastBatchUp(Notes);
      setIsPreviousDataUp(isJsonEqual(Notes, lastBatchUp));
      setHasMoreAbove(Notes.length > 1);
    }
  }

  // Until the reader scrolls, the top-most note is the dominant one.
  const topNoteId = allNotes[0]?.note_id;
  const activeNoteId = dominantNoteId ?? topNoteId;
  useEffect(() => {
    if (dominantNoteId === undefined && topNoteId !== undefined)
      updateURL(topNoteId.toString());
  }, [topNoteId, dominantNoteId]);

  // Leading-edge debounce (100 ms) of the visible-area check, run from scroll.
  const updateDominantNote = () => {
    const now = Date.now();
    const quiet = now - lastDominantCheck.current >= 100;
    lastDominantCheck.current = now;
    if (!quiet || allNotes.length === 0) return;
    const windowHeight = window.innerHeight;
    let maxVisibleArea = 0;
    let dominantNote = allNotes[0];
    allNotes.forEach((note) => {
      const element = noteRefs.current[note.note_id];
      if (element) {
        const rect = element.getBoundingClientRect();
        const visibleHeight =
          Math.min(rect.bottom, windowHeight) - Math.max(rect.top, 0);
        if (visibleHeight > maxVisibleArea) {
          maxVisibleArea = visibleHeight;
          dominantNote = note;
        }
      }
    });
    if (dominantNote.note_id !== activeNoteId) {
      setDominantNoteId(dominantNote.note_id);
      updateURL(dominantNote.note_id.toString());
    }
  };

  const handleScroll = (element: HTMLElement) => {
    const currentScrollTop = element.scrollTop;
    setScrollDirection(
      currentScrollTop > prevScrollTop.current ? 'down' : 'up',
    );
    prevScrollTop.current = currentScrollTop;
  };

  const fetchMoreDataDown = () => {
    if (!isNotesFetching && !isPreviousDataDown && allNotes.length > 0) {
      setCurrentNoteId(allNotes[allNotes.length - 1].note_id);
      setRequest('before');
    }
  };

  const fetchMoreDataUp = () => {
    if (!isNotesFetching && !isPreviousDataUp && allNotes.length > 0) {
      setCurrentNoteId(allNotes[0].note_id);
      setRequest('after');
    }
  };

  const ref = usePagedScroll<HTMLUListElement>({
    next: (direction) =>
      direction === 'down' ? fetchMoreDataDown() : fetchMoreDataUp(),
    rowCount: allNotes.length,
    hasMore: { down: hasMoreBelow, up: hasMoreAbove },
    onScroll: (element) => {
      handleScroll(element);
      updateDominantNote();
    },
  });
  return (
    <div className="flex h-screen flex-col gap-5 bg-white/50 px-5 py-10">
      <NotesPageHeader />
      <List
        id="scrollableDiv"
        ref={ref}
        style={{
          height: 2000,
          overflow: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '2rem',
        }}
      >
        {isNotesFetching && scrollDirection === 'up' && (
          <div className="flex items-center justify-center">
            <CircularProgress size={40} />
          </div>
        )}
        {isNotesLoading ? (
          <LoaderComponent />
        ) : (
          allNotes &&
          allNotes.length > 0 &&
          allNotes.map((note) => {
            return (
              <div
                key={note.note_id}
                className="w-full"
                ref={(el: any) => (noteRefs.current[note.note_id] = el)}
              >
                <SingleNote
                  note={note}
                  currentVoter={stakeKeyBech32}
                  isConnected={isConnected}
                />
              </div>
            );
          })
        )}
        {isNotesFetching && scrollDirection === 'down' && <LoaderComponent />}
        {allNotes.length === 0 && !isNotesLoading && <p>No notes</p>}
      </List>
    </div>
  );
}

export default NotesPage;
