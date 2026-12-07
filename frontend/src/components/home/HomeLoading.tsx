import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import {
  PlaceholderPanel,
  TimelineSkeleton,
} from '@/components/ui/ShapedLoader';
import './panels.css';

export function HomeLoading({ label }: { label: string }) {
  return (
    <div className="py-space-8" data-route-skeleton="home">
      <h1 className="sr-only">{label}</h1>
      <p role="status" className="sr-only">
        {label}
      </p>
      <div aria-hidden="true" aria-busy="true">
        <div className="home-opening gap-space-6 grid min-w-0 lg:grid-cols-12">
          <div className="gap-space-4 flex min-w-0 flex-col lg:col-span-7">
            <Skeleton className="h-28 w-full max-w-[676px]" />
            <Skeleton className="h-12 w-4/5" />
            <div className="flex gap-3">
              <Skeleton className="rounded-pill h-11 w-full max-w-[460px]" />
              <Skeleton className="rounded-pill h-11 w-24" />
            </div>
            <Skeleton className="h-5 w-56" />
          </div>
          <div className="min-w-0 lg:col-span-5">
            <PlaceholderPanel className="min-h-[28rem]" />
          </div>
        </div>
        <div className="home-panels">
          <PlaceholderPanel className="min-h-28" />
          <div className="home-lower-columns gap-space-8 grid min-w-0">
            <div>
              <Skeleton className="mb-4 h-10 w-48" />
              <TimelineSkeleton />
            </div>
            <div className="grid content-start gap-4">
              <Skeleton className="h-10 w-40" />
              <PlaceholderPanel />
              <PlaceholderPanel />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
