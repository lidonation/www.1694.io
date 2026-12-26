import type { ReactNode } from 'react';
import DRepsTable from '@/components/molecules/DRepsTable';
import { getDirectoryPage } from '@/services/requests/getDirectoryPage';
import type { DirectoryState } from '@/lib/directory';

export type DirectoryRows = NonNullable<
  Awaited<ReturnType<typeof getDirectoryPage>>
>['data'];

export async function DirectoryResults({
  state,
  structuredData,
}: {
  state: DirectoryState;
  /** Describes the rows read; not called when the list could not be read. */
  structuredData?: (rows: DirectoryRows) => ReactNode;
}) {
  const data = await getDirectoryPage(state);
  return (
    <>
      {data && structuredData?.(data.data)}
      <DRepsTable
        {...state}
        initialData={data ?? undefined}
        serverUnavailable={!data}
        resultCountState={state}
      />
    </>
  );
}
