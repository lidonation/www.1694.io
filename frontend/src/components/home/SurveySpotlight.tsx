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
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { parseSurveyListParams } from '@/lib/surveyListParams';
import { getSurveys } from '@/services/requests/surveys';
import type { SurveyListRow } from '@/services/requests/surveys.contract';
import { surveyPath } from '@/components/surveys/surveyRows';

const control =
  'rounded-medium border border-current px-3 py-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2';

export function spotlightRows(rows: SurveyListRow[], random = Math.random) {
  const open = rows.filter(
    (row) =>
      row.valid &&
      row.status === 'open' &&
      !row.final &&
      (row.closes_at == null || row.closes_at * 1000 > Date.now()),
  );
  for (let i = open.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [open[i], open[j]] = [open[j], open[i]];
  }
  return open;
}

export function SurveySpotlight() {
  const t = useTranslations('surveySpotlight');
  const list = useTranslations('surveyList');
  const [rows, setRows] = useState<SurveyListRow[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void getSurveys(parseSurveyListParams({ status: 'open' }), {
      signal: controller.signal,
    }).then((result) => {
      if (!controller.signal.aborted && result.kind === 'ok')
        setRows(spotlightRows(result.data.data));
    });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const nextClose = Math.min(
      ...rows.map((row) => (row.closes_at ?? Infinity) * 1000),
    );
    if (!Number.isFinite(nextClose)) return;
    // Browser timers overflow beyond about 25 days. Recheck without reshuffling.
    const timer = window.setTimeout(
      () => {
        const now = Date.now();
        setRows(
          rows.filter(
            (row) => row.closes_at == null || row.closes_at * 1000 > now,
          ),
        );
      },
      Math.min(nextClose - Date.now(), 2_147_483_647),
    );
    return () => window.clearTimeout(timer);
  }, [rows]);
  if (!rows.length) return null;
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
              className="min-w-0 shrink-0 basis-full p-1"
            >
              <strong>
                {t('title')}
                {multiple && ` · ${index + 1} / ${rows.length}`}
              </strong>
              <h2
                className="type-title-lg my-2 line-clamp-2 wrap-anywhere"
                dir="auto"
              >
                {row.title?.trim() || list('untitled')}
              </h2>
              <div className="type-body-small flex flex-wrap gap-x-4">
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
                className="rounded-medium bg-action-on-primary text-action-primary focus-visible:outline-action-on-primary mt-4 inline-block px-4 py-2 font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {t('take')} →
              </Link>
            </CarouselItem>
          ))}
        </CarouselContent>
      </CarouselViewport>
      {multiple && (
        <div className="mt-3 flex flex-wrap gap-2 ps-1">
          <CarouselPlayToggle className={control}>
            {(state) => (state.playing ? t('pause') : t('play'))}
          </CarouselPlayToggle>
          <CarouselPrevious className={control} aria-label={t('previous')}>
            ←
          </CarouselPrevious>
          <CarouselNext className={control} aria-label={t('next')}>
            →
          </CarouselNext>
        </div>
      )}
    </Carousel>
  );
}
