import DRepsTable from '@/components/molecules/DRepsTable';
import { getDirectoryPage } from '@/services/requests/getDirectoryPage';
import type { DirectoryState } from '@/lib/directory';

export async function DirectoryResults({ state }: { state: DirectoryState }) {
  const data = await getDirectoryPage(state);
  return (
    <DRepsTable
      {...state}
      initialData={data ?? undefined}
      serverUnavailable={!data}
      resultCountState={state}
    />
  );
}
