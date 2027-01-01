'use client';

import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { mobileDestinations } from '@/components/layout/mobile-menu.types';
import { useEntityTranslations } from '@/components/entities/useEntityTranslations';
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

const stubText = {
  'not-published': {
    badge: 'notPublished',
    name: 'unpublishedName',
    explanation: 'unpublishedExplanation',
  },
  'not-imported': {
    badge: 'notImported',
    name: 'unimportedName',
    explanation: 'unimportedExplanation',
  },
  'not-awarded': {
    badge: 'notAwarded',
    name: 'notAwardedName',
    explanation: 'notAwardedExplanation',
  },
  'not-applicable': {
    badge: 'notApplicable',
    name: 'notApplicableName',
    explanation: 'notApplicableExplanation',
  },
} as const;

export function FigureStub(props: FigureStubProps) {
  const { metric, sourceName } = props;
  const et = useEntityTranslations();
  const t = useFigureTranslations();
  const entity = props.state === 'not-attributable' ? undefined : props.entity;
  const defaultAction = useStubAction(entity);
  const profile =
    props.state !== 'not-attributable' &&
    props.destination === 'profile' &&
    entity;
  const action = profile
    ? { href: entityPath(entity.slug), text: et('card.viewProfile') }
    : defaultAction;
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
  const text = stubText[props.state];
  const explanation =
    unpublished && entity
      ? t('unpublishedBy', { name: entity.name })
      : t(text.explanation);
  return (
    <figure
      aria-label={named(t(text.name, { metric }))}
      data-figure-state={props.state}
      className="text-text-primary gap-space-2 flex min-w-0 flex-col items-start"
    >
      <Badge
        kind="neutral"
        outlined
        mark={
          props.state === 'not-awarded' || props.state === 'not-applicable'
            ? 'dash'
            : 'ring'
        }
      >
        {t(text.badge)}
      </Badge>
      {!props.badgeOnly && (
        <figcaption className="type-body-small min-w-0 wrap-anywhere">
          {explanation}
        </figcaption>
      )}
      {unpublished && !props.badgeOnly && (
        <span className="inline-flex items-center [&>a]:min-h-11">
          <Link
            href={action.href}
            arrow={Boolean(entity)}
            aria-label={
              profile
                ? et('card.viewProfileName', { name: entity.name })
                : undefined
            }
          >
            {action.text}
          </Link>
        </span>
      )}
    </figure>
  );
}
