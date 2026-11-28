import { Badge } from '@/components/ui/Badge';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Button } from '@/components/ui/Button';
import { headerDestinations as routes } from './header.types';
import type { ComingLaterProps } from './comingLater.types';

export function ComingLater(props: ComingLaterProps) {
  const { title, description, badge } = props;
  const text = (
    <p
      className={
        props.embedded
          ? 'type-body text-text-secondary mt-space-2'
          : 'type-body-large text-text-secondary mt-space-3 mb-space-6'
      }
    >
      {description}
    </p>
  );
  if (props.embedded) {
    return (
      <div className="py-space-5 max-w-[40rem]" data-coming-later="">
        <Badge kind="warning">{badge}</Badge>
        <h3 className="type-title-lg text-text-primary mt-space-4">{title}</h3>
        {text}
      </div>
    );
  }
  return (
    <div className="pt-space-6 pb-space-9">
      <Breadcrumbs items={props.breadcrumbs} />
      <div className="mt-space-8 max-w-[40rem]">
        <Badge kind="warning">{badge}</Badge>
        <h1 className="type-title-xl text-text-primary mt-space-4">{title}</h1>
        {text}
        <Button href={routes.home}>{props.homeLabel}</Button>
      </div>
    </div>
  );
}
