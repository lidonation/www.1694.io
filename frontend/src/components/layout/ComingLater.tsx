import { Badge } from '@/components/ui/Badge';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Button } from '@/components/ui/Button';
import { headerDestinations as routes } from './header.types';
import type { ComingLaterProps } from './comingLater.types';

export function ComingLater({
  title,
  description,
  breadcrumbs,
  badge,
  homeLabel,
}: ComingLaterProps) {
  return (
    <div className="pt-space-6 pb-space-9">
      <Breadcrumbs items={breadcrumbs} />
      <div className="mt-space-8 max-w-[40rem]">
        <Badge kind="warning">{badge}</Badge>
        <h1 className="type-title-xl text-text-primary mt-space-4">{title}</h1>
        <p className="type-body-large text-text-secondary mt-space-3 mb-space-6">
          {description}
        </p>
        <Button href={routes.home}>{homeLabel}</Button>
      </div>
    </div>
  );
}
