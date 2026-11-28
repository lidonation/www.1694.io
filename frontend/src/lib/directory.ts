export type DirectorySearchParams = Record<
  string,
  string | string[] | undefined
>;

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;
const choice = (value: string | undefined, values: readonly string[]) =>
  values.includes(value) ? value : undefined;

export function parseDirectoryState(params: DirectorySearchParams) {
  const page = Number(first(params.page));
  return {
    query: first(params.s) || '',
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    sort:
      choice(first(params.sort), [
        'voting_power',
        'live_stake',
        'delegators',
        'votes',
      ]) || 'voting_power',
    order: choice(first(params.order), ['asc', 'desc']) || 'desc',
    onChainStatus: choice(first(params.on_chain), ['active', 'inactive']),
    campaignStatus: choice(first(params.campaign), ['claimed', 'unclaimed']),
    includeRetired: choice(first(params.include_retired), ['true']),
    type: choice(first(params.type), ['has_script']),
  };
}
export type DirectoryState = ReturnType<typeof parseDirectoryState>;
