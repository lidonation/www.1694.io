import { Skeleton } from '@/components/ui/LoadingPlaceholder';

const rows = ['one', 'two', 'three', 'four', 'five', 'six'];

export function ActionListLoading({ label }: { label: string }) {
  return (
    <div>
      <p role="status" className="sr-only">
        {label}
      </p>
      <div aria-hidden="true" aria-busy="true">
        <div className="rounded-medium border-border-subtle bg-surface-raised hidden overflow-hidden border lg:block">
          <div className="bg-surface-sunken flex h-10 items-center justify-between gap-5 px-5">
            {rows.map((row) => (
              <Skeleton key={row} className="h-4 w-20" />
            ))}
          </div>
          {rows.map((row) => (
            <div
              key={row}
              className="border-border-subtle flex min-h-20 items-center gap-5 border-t px-5"
            >
              <div className="grid flex-1 gap-2">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-1/3" />
              </div>
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:hidden">
          {rows.map((row) => (
            <div
              key={row}
              className="rounded-medium border-border-subtle bg-surface-raised grid min-h-48 content-start gap-3 border p-4"
            >
              <div className="flex gap-2">
                <Skeleton className="h-6 w-24" />
                <Skeleton className="h-6 w-20" />
              </div>
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-24 justify-self-end" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
