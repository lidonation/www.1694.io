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
          <div className="bg-surface-sunken gap-space-5 px-space-5 flex h-10 items-center justify-between">
            {rows.map((row) => (
              <Skeleton key={row} className="h-4 w-20" />
            ))}
          </div>
          {rows.map((row) => (
            <div
              key={row}
              className="border-border-subtle gap-space-5 px-space-5 flex min-h-20 items-center border-t"
            >
              <div className="gap-space-2 grid flex-1">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-1/3" />
              </div>
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
        </div>
        <div className="gap-space-3 grid md:grid-cols-2 lg:hidden">
          {rows.map((row) => (
            <div
              key={row}
              className="rounded-medium border-border-subtle bg-surface-raised gap-space-3 p-space-4 grid min-h-48 content-start border"
            >
              <div className="gap-space-2 flex">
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
