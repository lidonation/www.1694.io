import type { ReactNode } from 'react';
import DRepsTable from '@/components/molecules/DRepsTable';
import { getDirectoryPage } from '@/services/requests/getDirectoryPage';
import type { DirectoryState } from '@/lib/directory';

export async function DirectoryResults({
  state,
  structuredData,
}: {
  state: DirectoryState;
  /** Left out when the list could not be read. */
  structuredData?: ReactNode;
}) {
  const data = await getDirectoryPage(state);
  return (
    <>
      {data && structuredData}
      <DRepsTable
        {...state}
        initialData={data ?? undefined}
        serverUnavailable={!data}
        resultCountState={state}
      />
    </>
  );
}
