'use client';

import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { useCopyOutcome } from '@/hooks/useCopyOutcome';
import {
  getLinkKit,
  type SurveyLinkReference,
} from '@/services/requests/surveyLinks';

export function SurveyCopy({ text, label }: { text: string; label: string }) {
  const t = useTranslations('surveyBuilder');
  const { copy, outcome } = useCopyOutcome();
  return (
    <div>
      <Button type="button" variant="secondary" onClick={() => void copy(text)}>
        {label}
      </Button>
      <span role="status" className="ms-space-2">
        {outcome && t(outcome)}
      </span>
    </div>
  );
}

export function SurveyLinkKit({
  reference,
  nested = false,
}: {
  reference: SurveyLinkReference;
  nested?: boolean;
}) {
  const heading = useId();
  const t = useTranslations('surveyLinks');
  const builder = useTranslations('surveyBuilder');
  const kit = useQuery({
    queryKey: ['surveys', 'link-kit', reference.tx, reference.index],
    queryFn: ({ signal }) => getLinkKit(reference, signal),
    retry: false,
  });
  const Heading = nested ? 'h3' : 'h2';
  return (
    <section aria-labelledby={heading} className="space-y-space-4 min-w-0">
      <Heading id={heading} className="type-title-sm">
        {builder('linkKit')}
      </Heading>
      {kit.data && !kit.isError ? (
        <>
          {(
            [
              ['body.cip179', 'copyBody', kit.data.body.cip179],
              ['@context', 'copyContext', { '@context': kit.data['@context'] }],
            ] as const
          ).map(([name, copy, value]) => {
            const json = JSON.stringify(value, null, 2);
            return (
              <div key={name} className="space-y-space-2">
                <p className="type-label">
                  <code>{name}</code>
                </p>
                <pre className="bg-surface-raised rounded-medium p-space-3 wrap-anywhere whitespace-pre-wrap">
                  {json}
                </pre>
                <SurveyCopy label={builder(copy)} text={json} />
              </div>
            );
          })}
          {kit.data.submitActionInEpoch !== null && (
            <p>{t('submitEpoch', { epoch: kit.data.submitActionInEpoch })}</p>
          )}
          <p>{builder('submitAnchor')}</p>
        </>
      ) : kit.isPending ? (
        <p role="status">{builder('checking')}</p>
      ) : (
        <>
          <p role="status">{builder('kitUnavailable')}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void kit.refetch()}
            disabled={kit.isFetching}
          >
            {builder('checkAgain')}
          </Button>
        </>
      )}
    </section>
  );
}
