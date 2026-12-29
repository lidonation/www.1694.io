import { Skeleton } from './LoadingPlaceholder';

const previewRows = ['first', 'second', 'third'] as const;

export function TimelineSkeleton({ label }: { label?: string }) {
  return (
    <div>
      {label && (
        <p role="status" className="sr-only">
          {label}
        </p>
      )}
      <div aria-hidden="true" aria-busy="true">
        <div
          data-epoch-skeleton
          className="border-border-subtle gap-space-4 flex min-h-16 items-center border-b"
        >
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-4 w-36" />
        </div>
        {previewRows.map((row) => (
          <div
            key={row}
            data-activity-skeleton
            className="gap-space-3 py-space-4 grid min-w-0 md:grid-cols-[7.5rem_minmax(0,1fr)]"
          >
            <Skeleton className="h-4 w-20" />
            <div className="border-border-control gap-space-3 ps-space-5 flex min-h-24 flex-col border-s-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PlaceholderPanel({ className }: { className?: string }) {
  return (
    <div
      className={`border-border-subtle bg-surface-raised rounded-large p-space-5 gap-space-3 flex min-w-0 flex-col border ${className ?? ''}`}
    >
      <Skeleton className="h-5 w-2/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-4/5" />
    </div>
  );
}

// Shared with the loaded list, so cards land where their placeholders stood.
export const proposalGridClass =
  'gap-space-5 tablet:grid-cols-2 grid grid-cols-1';

export function ProposalGridSkeleton() {
  return (
    <div className={proposalGridClass} data-loading-slot="proposal-grid">
      {Array.from({ length: 12 }, (_, slot) => (
        <div
          key={slot}
          data-proposal-skeleton
          className="border-border-subtle bg-surface-raised rounded-large p-space-5 gap-space-4 flex min-h-80 flex-col border"
        >
          <div className="gap-space-2 flex">
            <Skeleton className="h-6 w-20" />
            <Skeleton className="h-6 w-24" />
          </div>
          <Skeleton className="h-6 w-4/5" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
          <div className="gap-space-3 grid grid-cols-2">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
          <Skeleton className="mt-auto h-10 w-32" />
        </div>
      ))}
    </div>
  );
}

export type RouteShape =
  | 'profile'
  | 'voter'
  | 'proposals'
  | 'pulse'
  | 'analytics'
  | 'form'
  | 'notes'
  | 'voting';

const sideBySide =
  'gap-space-6 grid min-w-0 items-start lg:grid-cols-[minmax(0,1fr)_18.75rem]';

export function RouteSkeleton({
  label,
  shape,
}: {
  label: string;
  shape: RouteShape;
}) {
  return (
    <div
      data-route-skeleton={shape}
      className="gap-space-5 py-space-6 flex min-w-0 flex-col"
    >
      <h1 className="sr-only">{label}</h1>
      <p role="status" className="sr-only">
        {label}
      </p>
      <div
        aria-hidden="true"
        aria-busy="true"
        className="gap-space-5 flex min-w-0 flex-col"
      >
        <Skeleton className="h-5 w-40" />
        <div className="gap-space-4 flex min-w-0 items-center">
          {shape === 'profile' && (
            <Skeleton className="rounded-pill size-16 shrink-0" />
          )}
          <div className="gap-space-3 flex min-w-0 flex-1 flex-col">
            <Skeleton className="h-10 w-80 max-w-full" />
            <Skeleton className="h-5 w-2/3" />
          </div>
        </div>
        {shape !== 'notes' && (
          <div className="border-border-subtle gap-space-3 pb-space-3 flex flex-wrap border-b">
            {previewRows.map((row) => (
              <Skeleton key={row} className="rounded-pill h-10 w-24" />
            ))}
          </div>
        )}
        {(shape === 'profile' ||
          shape === 'voter' ||
          shape === 'analytics') && (
          <div className="gap-space-3 grid sm:grid-cols-3">
            {previewRows.map((row) => (
              <PlaceholderPanel key={row} />
            ))}
          </div>
        )}
        {shape === 'proposals' ? (
          <ProposalGridSkeleton />
        ) : shape === 'analytics' ? (
          <div className="gap-space-5 grid lg:grid-cols-2">
            {previewRows.map((row) => (
              <PlaceholderPanel key={row} className="min-h-72" />
            ))}
          </div>
        ) : shape === 'profile' || shape === 'pulse' || shape === 'voter' ? (
          <div className={sideBySide}>
            <div data-loading-slot="main">
              <TimelineSkeleton />
            </div>
            <div data-loading-slot="aside" className="gap-space-3 grid">
              {previewRows.map((row) => (
                <PlaceholderPanel key={row} />
              ))}
            </div>
          </div>
        ) : shape === 'form' ? (
          <div className="gap-space-5 grid max-w-2xl">
            {previewRows.map((row) => (
              <div key={row} className="gap-space-2 grid">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-11" />
              </div>
            ))}
            <Skeleton className="h-28" />
            <Skeleton className="rounded-pill h-11 w-28" />
          </div>
        ) : (
          <div className="gap-space-5 grid md:grid-cols-2">
            {previewRows.map((row) => (
              <PlaceholderPanel key={row} className="min-h-48" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
