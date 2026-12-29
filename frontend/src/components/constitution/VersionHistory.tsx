import { useConstitutionReaderTranslations } from '@/lib/constitutionReaderMessages';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { cx } from '@/components/ui/classes';
import type {
  ConstitutionHistory,
  ConstitutionHistoryRow,
  ConstitutionVersion,
  ConstitutionView,
} from '@/lib/constitutionHistory';
import {
  constitutionCompareHref,
  constitutionHistoryId,
  constitutionPath,
  compareDefaults,
  historyLine,
  shortHash,
  type HistoryLine,
} from '@/lib/constitutionReader';
import { englishText } from './englishText';
import { useConstitutionDates } from './useConstitutionDates';
import { GovernanceActionLink } from './VersionActions';
import { VersionPickers } from './VersionPickers';
import { versionBadge } from './versionStatus';

function HistoryLineText({
  version,
  row,
  network,
}: {
  version: ConstitutionVersion;
  row: ConstitutionHistoryRow;
  network: ConstitutionHistory['network'];
}) {
  const t = useConstitutionReaderTranslations();
  const dates = useConstitutionDates(network);
  const line = historyLine(version, row.status);
  if (!line) return null;
  const { key, ...values } = line;
  const text =
    'e' in values
      ? t(key, { e: values.e, d: dates.epoch(values.e) })
      : t(key, values);
  return <p className="type-body-small text-text-secondary">{text}</p>;
}

function HistoryItem({
  version,
  row,
  network,
  currentId,
  textUnavailable,
}: {
  version: ConstitutionVersion;
  row: ConstitutionHistoryRow;
  network: ConstitutionHistory['network'];
  currentId: string | null;
  textUnavailable: boolean;
}) {
  const t = useConstitutionReaderTranslations();
  const badge = versionBadge(version, row.status);
  const nameValues = {
    v: version.name,
    name: englishText,
  };
  return (
    <li
      aria-current={row.reading ? 'true' : undefined}
      className={cx(
        'gap-space-1 p-space-4 flex flex-col',
        row.reading && 'bg-surface-sunken',
      )}
    >
      <div className="gap-x-space-3 gap-y-space-2 flex flex-wrap items-center">
        <h3 className="type-body-strong" lang="en">
          {version.name}
        </h3>
        <Badge kind={badge.kind}>{t(badge.key)}</Badge>
        {textUnavailable ? (
          <Badge kind="warning">{t('stTextUnavailable')}</Badge>
        ) : null}
      </div>
      <HistoryLineText version={version} row={row} network={network} />
      {version.anchor ? (
        <p className="type-caption text-text-secondary gap-x-space-3 gap-y-space-1 flex flex-wrap items-center">
          <span>{t('fHash')}</span>
          <code
            lang="en"
            className="type-mono-small text-text-primary"
            title={version.anchor.hash}
          >
            {shortHash(version.anchor.hash)}
          </code>
        </p>
      ) : null}
      <div className="constitution-history-links gap-x-space-5 flex flex-wrap items-center">
        {row.reading ? (
          <span className="type-label text-text-secondary inline-flex min-h-11 items-center">
            {t('youAreReading')}
          </span>
        ) : (
          <Link
            href={`${constitutionPath}${row.readHref === '?' ? '' : row.readHref}`}
          >
            <span aria-hidden="true">{t('readThis')}</span>
            <span className="sr-only">
              {t.rich('readThisNamed', nameValues)}
            </span>
          </Link>
        )}
        {version.actionId ? (
          <GovernanceActionLink id={version.actionId}>
            <span aria-hidden="true">{t('actionLink')}</span>
            <span className="sr-only">
              {t.rich('actionLinkNamed', nameValues)}
            </span>
          </GovernanceActionLink>
        ) : (
          <span className="type-body-small text-text-secondary inline-flex min-h-11 items-center">
            {t('noActionShort')}
          </span>
        )}
        {row.compareWithCurrent && currentId ? (
          <Link href={constitutionCompareHref(version.id, currentId)}>
            <span aria-hidden="true">{t('compareWithInForce')}</span>
            <span className="sr-only">
              {t.rich('compareWithInForceNamed', nameValues)}
            </span>
          </Link>
        ) : null}
      </div>
    </li>
  );
}

function pickerLine(line: HistoryLine | null) {
  if (!line) return null;
  if ('e' in line)
    return {
      key: line.key === 'hInForce' ? 'pickSince' : 'pickEntered',
      values: { e: line.e },
    } as const;
  if ('b' in line)
    return { key: 'pickRange', values: { a: line.a, b: line.b } } as const;
  return { key: 'pickProposed', values: { a: line.a } } as const;
}

function historyItems(history: ConstitutionHistory, view: ConstitutionView) {
  return view.rows.flatMap((row) => {
    const version = history.versions.find(({ id }) => id === row.id);
    return version ? [{ row, version }] : [];
  });
}

export function comparisonVersionOptions(
  history: ConstitutionHistory,
  view: ConstitutionView,
  t: ReturnType<typeof useConstitutionReaderTranslations>,
) {
  return historyItems(history, view).map(({ row, version }) => {
    const badge = versionBadge(version, row.status);
    const line = pickerLine(historyLine(version, row.status));
    return {
      id: version.id,
      name: version.name,
      badge: { kind: badge.kind, label: t(badge.key) },
      line: line ? t(line.key, line.values) : null,
    };
  });
}

export function VersionHistory({
  history,
  view,
  textUnavailableId,
}: {
  history: ConstitutionHistory;
  view: ConstitutionView;
  textUnavailableId?: string;
}) {
  const t = useConstitutionReaderTranslations();
  const items = historyItems(history, view);
  const options = comparisonVersionOptions(history, view, t);
  const defaults = compareDefaults(history, view);
  return (
    <section aria-labelledby={constitutionHistoryId}>
      <h2 id={constitutionHistoryId} className="cip-anchor type-title-lg">
        {t('historyHead')}
      </h2>
      <p className="text-text-secondary mt-space-2 mb-space-5">
        {t('historyIntro')}
      </p>
      <VersionPickers
        options={options}
        defaultFrom={defaults.from}
        defaultTo={defaults.to}
      />
      <ol className="constitution-list rounded-medium border-border-subtle bg-surface-raised divide-border-subtle divide-y overflow-hidden border">
        {items.map(({ row, version }) => (
          <HistoryItem
            key={row.id}
            version={version}
            row={row}
            network={history.network}
            currentId={view.currentId}
            textUnavailable={row.id === textUnavailableId}
          />
        ))}
      </ol>
    </section>
  );
}
