export type DelegatorOrder = 'asc' | 'desc';

/** Newest delegation first unless the URL asks for the oldest. */
export function readDelegatorsOrder(params: URLSearchParams): DelegatorOrder {
  return params.get('order') === 'asc' ? 'asc' : 'desc';
}

/** Keeps unrelated parameters; drops the retired page and sort state. */
export function delegatorsQuery(
  params: URLSearchParams,
  order: DelegatorOrder,
): string {
  const next = new URLSearchParams(params);
  next.delete('page');
  next.delete('sort');
  next.delete('order');
  const rest = next.toString();
  return rest ? `order=${order}&${rest}` : `order=${order}`;
}

export function isEpoch(value: number | null | undefined): value is number {
  return Number.isSafeInteger(value) && value >= 0;
}

export function delegationDuration(
  current: number | null | undefined,
  start: number | null | undefined,
): number | null {
  if (!isEpoch(current) || !isEpoch(start) || start > current) return null;
  return current - start;
}
