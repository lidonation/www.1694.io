'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  parseActionVotesParams,
  writeActionVotesParams,
  type ActionVotesState,
} from '@/lib/governanceActionParams';
import type { VoterBody } from '@/lib/actionVoters';

export function useActionVotesUrl(
  observed: ActionVotesState,
  defaultBody: VoterBody,
) {
  const pathname = usePathname();
  const { push } = useRouter();
  const current = writeActionVotesParams(observed, {}, defaultBody).toString();
  const [isPending, startTransition] = useTransition();
  const [navigation, setNavigation] = useState({
    observed: current,
    pending: [] as string[],
    externalSearch: { query: observed.q },
  });
  let { pending, externalSearch } = navigation;
  if (navigation.observed !== current) {
    const acknowledged = pending.indexOf(current);
    if (acknowledged < 0) externalSearch = { query: observed.q };
    pending = acknowledged < 0 ? [] : pending.slice(acknowledged + 1);
    setNavigation({ observed: current, pending, externalSearch });
  }
  const state = parseActionVotesParams(
    new URLSearchParams(pending.at(-1) ?? current),
    defaultBody,
  ).state;
  const write = (changes: Partial<ActionVotesState>) => {
    // The URL holds the trimmed query the server reads back; writing the raw
    // draft would never be acknowledged and would reset paging. Control
    // characters (a pasted tab) become spaces, since the votes search refuses
    // them and a refused query would come back empty and erase the draft.
    const normalized =
      changes.q === undefined
        ? changes
        : { ...changes, q: changes.q.replace(/\p{Cc}/gu, ' ').trim() };
    const next = writeActionVotesParams(
      state,
      normalized,
      defaultBody,
    ).toString();
    if (next === (pending.at(-1) ?? current)) return;
    setNavigation({
      observed: current,
      pending: [...pending, next],
      externalSearch,
    });
    startTransition(() =>
      push(`${pathname}${next ? `?${next}` : ''}`, { scroll: false }),
    );
  };
  const href = (page: number) => {
    const query = writeActionVotesParams(
      state,
      { page },
      defaultBody,
    ).toString();
    return `${pathname}${query ? `?${query}` : ''}`;
  };
  return { state, write, href, isPending, externalSearch };
}
