import { PlaceholderPanel } from '@/components/ui/ShapedLoader';
import { useTranslations } from 'next-intl';
import { useConstitutionReaderTranslations } from '@/lib/constitutionReaderMessages';
import { CipRetryButton } from '@/components/1694.io/CipRetryButton';
import { ReaderFrame } from '@/components/learn/ReaderFrame';
import { learnTrail } from '@/lib/pageTrails';
import TableOfContents from '@/components/molecules/table-of-contents';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import {
  ledgerNoticeMessages,
  type ConstitutionHistory,
  type ConstitutionView,
} from '@/lib/constitutionHistory';
import {
  constitutionCompareHref,
  constitutionGuardrailsId,
  constitutionHistoryId,
  constitutionTextId,
  replacedVersion,
} from '@/lib/constitutionReader';
import { actionAnchorLink } from '@/lib/governanceActionAnchor';
import type { ConstitutionTextResult } from '@/services/requests/getConstitutionText';
import { englishText } from './englishText';
import { ConstitutionDocument } from './ConstitutionDocument';
import { Guardrails } from './Guardrails';
import { OlderVersionNotice } from './OlderVersionNotice';
import { VersionCard } from './VersionCard';
import { VersionHistory } from './VersionHistory';

export function ConstitutionReader({
  history,
  view,
  result,
  loading,
  unavailable,
}: {
  history?: ConstitutionHistory;
  view?: ConstitutionView;
  result?: ConstitutionTextResult;
  loading?: boolean;
  unavailable?: boolean;
}) {
  const t = useConstitutionReaderTranslations();
  const translate = useTranslations();
  const selected = history?.versions.find(({ id }) => id === view?.selectedId);
  const current = history?.versions.find(({ id }) => id === view?.currentId);
  const status = view?.rows.find(({ id }) => id === selected?.id)?.status;
  const previous = history ? replacedVersion(history, current) : undefined;
  const original = actionAnchorLink(selected?.anchor?.url ?? null)?.href;
  const headings = [
    ...(selected
      ? [{ id: constitutionTextId, text: t('tocText'), depth: 2 }]
      : []),
    ...(result?.text?.parts.flatMap(({ slug, title, label }) =>
      title ? [{ id: slug, text: label, depth: 3, lang: 'en' }] : [],
    ) ?? []),
    { id: constitutionHistoryId, text: t('tocHistory'), depth: 2 },
    ...(selected || unavailable
      ? [{ id: constitutionGuardrailsId, text: t('tocGuardrails'), depth: 2 }]
      : []),
  ];
  const ledger = view?.notice ? ledgerNoticeMessages(view.notice) : null;
  return (
    <ReaderFrame
      className="constitution-reader"
      title={t('title')}
      lead={t('lead')}
      breadcrumbs={learnTrail(
        translate('shell.home'),
        translate('cipReader.learn'),
        translate('shell.constitution'),
      )}
      header={
        <>
          <div className="gap-space-2 flex flex-wrap">
            <Badge kind="info">{t('srcBadge')}</Badge>
            {current?.enteredForceEpoch != null ? (
              <Badge kind="success">
                {t('inForceSince', { e: current.enteredForceEpoch })}
              </Badge>
            ) : null}
          </div>
          {selected && selected.id !== current?.id ? (
            <OlderVersionNotice version={selected} current={current} />
          ) : null}
        </>
      }
      source={
        loading ? (
          <div className="cip-source" aria-hidden="true">
            <Skeleton className="h-72 w-full" />
          </div>
        ) : selected && history && status ? (
          <VersionCard
            version={selected}
            network={history.network}
            status={status}
            result={result}
            original={original}
            compare={
              selected.id === current?.id && previous
                ? constitutionCompareHref(previous.id, selected.id)
                : undefined
            }
          />
        ) : null
      }
      contents={
        loading ? (
          <div className="cip-contents" aria-hidden="true">
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <TableOfContents
            label={t('onPage')}
            headings={headings}
            mobileDisclosure
          />
        )
      }
    >
      {loading ? (
        <LoadingPlaceholder label={t('loading')}>
          <Skeleton className="h-8 w-2/3" />
          <PlaceholderPanel className="min-h-40" />
          <PlaceholderPanel className="min-h-40" />
        </LoadingPlaceholder>
      ) : (
        <div className="gap-space-7 flex flex-col" data-content-reveal>
          {selected ? (
            <section aria-labelledby={constitutionTextId}>
              <h2
                className="cip-anchor type-title-lg mb-space-3"
                id={constitutionTextId}
              >
                {t('textHead')}
              </h2>
              {result?.text ? (
                <>
                  <p className="text-text-secondary mb-space-1">
                    {t.rich('textSub', {
                      v: selected.name,
                      name: englishText,
                    })}
                  </p>
                  <p className="text-text-secondary mb-space-5">
                    {t('origLang')}
                  </p>
                  {result.textCheck === 'mismatch' ? (
                    <Alert kind="danger" title={t('mismatchT')}>
                      {t('mismatchB')}
                    </Alert>
                  ) : null}
                  <ConstitutionDocument document={result.text} />
                </>
              ) : (
                <div className="gap-space-4 flex flex-col items-start">
                  <Alert kind="danger" title={t('unavT')}>
                    {t('unavB')}
                  </Alert>
                  <div className="gap-space-3 flex flex-wrap">
                    <CipRetryButton label={t('retry')} />
                    {original ? (
                      <Button href={original} external variant="secondary">
                        {t('readOriginal')}
                      </Button>
                    ) : null}
                  </div>
                </div>
              )}
            </section>
          ) : null}
          {unavailable ? (
            <div className="gap-space-4 flex flex-col items-start">
              <Alert kind="danger" title={t('historyUnavailable')}>
                {t('historyUnavailableBody')}
              </Alert>
              <CipRetryButton label={t('retry')} />
            </div>
          ) : null}
          {ledger ? (
            <Alert kind="warning" title={translate(ledger.title)}>
              {translate(ledger.body)}
            </Alert>
          ) : null}
          {history && view ? (
            <VersionHistory
              history={history}
              view={view}
              textUnavailableId={
                selected && !result?.text ? selected.id : undefined
              }
            />
          ) : (
            <section aria-labelledby={constitutionHistoryId}>
              <h2
                id={constitutionHistoryId}
                className="cip-anchor type-title-lg"
              >
                {t('historyHead')}
              </h2>
            </section>
          )}
          {selected || unavailable ? (
            <Guardrails
              history={history}
              version={selected}
              document={result?.text}
            />
          ) : null}
        </div>
      )}
    </ReaderFrame>
  );
}
