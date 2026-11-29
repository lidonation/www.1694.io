export type DelegatorSort = 'power' | 'epoch';
export type DelegatorOrder = 'asc' | 'desc';
export type DelegatorsState = {
  page: number;
  sort: DelegatorSort;
  order: DelegatorOrder;
};

export function readDelegatorsState(params: URLSearchParams): DelegatorsState {
  const page = Number(params.get('page'));
  return {
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    sort: params.get('sort') === 'epoch' ? 'epoch' : 'power',
    order: params.get('order') === 'asc' ? 'asc' : 'desc',
  };
}

// Parses a combined `<sort>-<order>` choice such as `epoch-asc`; anything else is null.
export function readDelegatorsSort(
  value: string,
): Pick<DelegatorsState, 'sort' | 'order'> | null {
  const [sort, order, ...rest] = value.split('-');
  if (rest.length > 0) return null;
  if (sort !== 'power' && sort !== 'epoch') return null;
  if (order !== 'asc' && order !== 'desc') return null;
  return { sort, order };
}

export function isEpoch(value: number | null | undefined): value is number {
  return Number.isSafeInteger(value) && value >= 0;
}

export function delegatorsQuery(
  params: URLSearchParams,
  state: DelegatorsState,
): string {
  const next = new URLSearchParams(params);
  next.set('page', String(state.page));
  next.set('sort', state.sort);
  next.set('order', state.order);
  return next.toString();
}

export function delegationDuration(
  current: number | null | undefined,
  start: number | null | undefined,
): number | null {
  if (!isEpoch(current) || !isEpoch(start) || start > current) return null;
  return current - start;
}

export function indexedAda(value: number | string | null): number | null {
  if (value === null || (typeof value === 'string' && !value.trim()))
    return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}
