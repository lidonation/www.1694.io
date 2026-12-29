'use client';

import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  CarouselPlayToggle,
  CarouselViewport,
} from '@ui-sdk/react/carousel';
import { useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { Icon } from '@/components/ui/Icon';
import type { SurveyListRow } from '@/services/requests/surveys.contract';
import { surveyPath } from '@/components/surveys/surveyRows';

const control =
  'rounded-medium border border-current px-space-3 py-space-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2';

export function SurveyCarousel({ rows }: { rows: SurveyListRow[] }) {
  const t = useTranslations('surveySpotlight');
  const list = useTranslations('surveyList');
  const multiple = rows.length > 1;
  return (
    <Carousel
      key={multiple ? 'rotating' : 'static'}
      aria-label={t('title')}
      loop={multiple}
      defaultPlaying={multiple}
      interval={6000}
      className="mt-space-6 rounded-large bg-action-primary p-space-6 text-action-on-primary relative min-w-0 overflow-hidden"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 340 240"
        className="pointer-events-none absolute inset-y-0 right-[4%] hidden h-full w-1/3 md:block"
        fill="none"
        stroke="currentColor"
      >
        {Array.from({ length: 11 }, (_, i) => (
          <circle key={i} cx="170" cy="120" r={80 + i * 11} opacity=".25" />
        ))}
        <g transform="rotate(12 170 120)">
          <rect
            x="108"
            y="39"
            width="125"
            height="163"
            rx="12"
            fill="currentColor"
            opacity=".55"
          />
          <rect
            x="98"
            y="31"
            width="125"
            height="163"
            rx="12"
            fill="currentColor"
          />
          <g className="text-action-primary" strokeWidth="6">
            <path d="M118 59h76 M150 91h51m-51 32h42m-42 32h51" />
            <path d="M118 89l7 7 11-14m-18 39 7 7 11-14m-18 39 7 7 11-14" />
          </g>
        </g>
        <circle cx="218" cy="165" r="32" fill="#ff640a" stroke="none" />
        <path d="M203 165l11 11 20-23" strokeWidth="6" />
      </svg>
      <CarouselViewport className="overflow-x-auto overscroll-x-contain md:w-3/5">
        <CarouselContent className="flex">
          {rows.map((row, index) => (
            <CarouselItem
              key={surveyPath(row)}
              className="p-space-1 min-w-0 shrink-0 basis-full"
            >
              <strong>
                {t('title')}
                {multiple && ` · ${index + 1} / ${rows.length}`}
              </strong>
              <h2
                className="type-title-lg my-space-2 line-clamp-2 wrap-anywhere"
                dir="auto"
              >
                {row.title?.trim() || list('untitled')}
              </h2>
              <div className="type-body-small gap-x-space-4 flex flex-wrap">
                {row.end_epoch !== null && (
                  <span>{list('closes', { epoch: row.end_epoch })}</span>
                )}
                {row.answers_counted !== undefined && (
                  <span>
                    {list('answersCounted', { count: row.answers_counted })}
                  </span>
                )}
              </div>
              <Link
                prefetch={false}
                href={surveyPath(row)}
                aria-label={`${t('take')}: ${row.title?.trim() || list('untitled')}`}
                className="rounded-medium bg-action-on-primary text-action-primary focus-visible:outline-action-on-primary mt-space-4 gap-space-1 px-space-4 py-space-2 inline-flex items-center font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {t('take')}
                <Icon name="arrow-right" size={16} />
              </Link>
            </CarouselItem>
          ))}
        </CarouselContent>
      </CarouselViewport>
      {multiple && (
        <div className="mt-space-3 gap-space-2 ps-space-1 flex flex-wrap">
          <CarouselPlayToggle className={control}>
            {(state) => (state.playing ? t('pause') : t('play'))}
          </CarouselPlayToggle>
          <CarouselPrevious className={control} aria-label={t('previous')}>
            <span className="inline-flex rotate-180">
              <Icon name="arrow-right" size={16} />
            </span>
          </CarouselPrevious>
          <CarouselNext className={control} aria-label={t('next')}>
            <Icon name="arrow-right" size={16} />
          </CarouselNext>
        </div>
      )}
    </Carousel>
  );
}
