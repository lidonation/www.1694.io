'use client';

import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { mobileDestinations } from '@/components/layout/mobile-menu.types';
import { entityPath } from '@/lib/entityRoutes';
import { useFigureTranslations } from './useFigureTranslations';
import type { FigureStubProps, StubEntity } from './figures.types';

function useStubAction(entity?: StubEntity) {
  const t = useFigureTranslations();
  if (!entity)
    return { href: mobileDestinations.entities, text: t('linkWallet') };
  if (entity.status === 'unclaimed')
    return {
      href: entityPath(entity.slug, 'claim'),
      text: t('claimToPublish', { name: entity.name }),
    };
  return {
    href: entityPath(entity.slug, 'wallets'),
    text: t('linkForTransparency'),
  };
}

export function FigureStub(props: FigureStubProps) {
  const { metric, sourceName } = props;
  const t = useFigureTranslations();
  const entity = props.state === 'not-attributable' ? undefined : props.entity;
  const action = useStubAction(entity);
  const named = (value: string) =>
    sourceName ? t('figureName', { source: sourceName, value }) : value;
  if (props.state === 'not-attributable')
    return (
      <figure
        aria-label={named(
          t('unattributableName', { metric, reason: props.reason }),
        )}
        data-figure-state="not-attributable"
        className="text-text-primary gap-space-2 flex min-w-0 flex-col items-start"
      >
        <Badge kind="neutral" outlined mark="dash">
          {t('notAttributable')}
        </Badge>
        <figcaption className="type-body-small min-w-0 wrap-anywhere">
          {props.reason}
        </figcaption>
      </figure>
    );
  const unpublished = props.state === 'not-published';
  let explanation = t('unimportedExplanation');
  if (unpublished)
    explanation = entity
      ? t('unpublishedBy', { name: entity.name })
      : t('unpublishedExplanation');
  return (
    <figure
      aria-label={named(
        t(unpublished ? 'unpublishedName' : 'unimportedName', { metric }),
      )}
      data-figure-state={props.state}
      className="text-text-primary gap-space-2 flex min-w-0 flex-col items-start"
    >
      <Badge kind="neutral" outlined mark="ring">
        {t(unpublished ? 'notPublished' : 'notImported')}
      </Badge>
      {!props.badgeOnly && (
        <figcaption className="type-body-small min-w-0 wrap-anywhere">
          {explanation}
        </figcaption>
      )}
      {unpublished && !props.badgeOnly && (
        <span className="inline-flex items-center [&>a]:min-h-11">
          <Link href={action.href} arrow={Boolean(entity)}>
            {action.text}
          </Link>
        </span>
      )}
    </figure>
  );
}
