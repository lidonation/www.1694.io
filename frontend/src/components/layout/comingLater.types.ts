import type { BreadcrumbItem } from '@/components/ui/Breadcrumbs';

type ComingLaterText = { title: string; description: string; badge: string };

export type ComingLaterProps = ComingLaterText &
  (
    | { breadcrumbs: BreadcrumbItem[]; homeLabel: string; embedded?: never }
    // Inside a frame that already has the h1, the trail and the way back.
    | { embedded: true; breadcrumbs?: never; homeLabel?: never }
  );
