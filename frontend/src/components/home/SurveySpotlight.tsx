'use client';

import { startTransition, useEffect, useState } from 'react';
import { parseSurveyListParams } from '@/lib/surveyListParams';
import { getSurveys } from '@/services/requests/surveys';
import type { SurveyListRow } from '@/services/requests/surveys.contract';
import { openSurveyRows } from '@/components/surveys/surveyRows';
import type { SurveyCarousel } from './SurveyCarousel';

export function spotlightRows(rows: SurveyListRow[], random = Math.random) {
  const open = openSurveyRows(rows);
  for (let i = open.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [open[i], open[j]] = [open[j], open[i]];
  }
  return open;
}

export function SurveySpotlight() {
  const [rows, setRows] = useState<SurveyListRow[]>([]);
  const [view, setView] = useState<{ Carousel: typeof SurveyCarousel }>();
  useEffect(() => {
    const controller = new AbortController();
    // The carousel arrives with its first rows; without either, nothing shows.
    void Promise.all([
      getSurveys(parseSurveyListParams({ status: 'open' }), {
        signal: controller.signal,
      }),
      import('./SurveyCarousel'),
    ]).then(
      ([result, { SurveyCarousel: Carousel }]) => {
        if (controller.signal.aborted || result.kind !== 'ok') return;
        startTransition(() => {
          setView({ Carousel });
          setRows(spotlightRows(result.data.data));
        });
      },
      () => {},
    );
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
  if (!view || !rows.length) return null;
  return <view.Carousel rows={rows} />;
}
