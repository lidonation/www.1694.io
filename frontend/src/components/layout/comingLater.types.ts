import type { BreadcrumbItem } from '@/components/ui/Breadcrumbs';

export type ComingLaterProps = {
  title: string;
  description: string;
  breadcrumbs: BreadcrumbItem[];
  badge: string;
  homeLabel: string;
};
