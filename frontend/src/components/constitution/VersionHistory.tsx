import { useFormatter } from 'next-intl';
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
  constitutionEpochDate,
  constitutionHistoryId,
  constitutionPath,
  compareDefaults,
  historyLine,
  shortHash,
  type HistoryLine,
} from '@/lib/constitutionReader';
import { GovernanceActionLink } from './VersionActions';
import { VersionPickers } from './VersionPickers';
import { versionBadge } from './versionStatus';

function VersionName({ name }: { name: string }) {
  return (
    <span className="sr-only">
      : <span lang="en">{name}</span>
    </span>
  );
}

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
  const format = useFormatter();
  const line = historyLine(version, row.status);
  if (!line) return null;
  const { key, ...values } = line;
  const text =
    'e' in values
      ? t(key, {
          e: values.e,
          d: format.dateTime(constitutionEpochDate(network, values.e), {
            dateStyle: 'long',
            timeZone: 'UTC',
          }),
        })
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
  return (
    <li
      aria-current={row.reading ? 'true' : undefined}
      className={cx(
        'flex flex-col gap-1 p-4',
        row.reading && 'bg-surface-sunken',
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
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
        <p className="type-caption text-text-secondary flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>{t('fHash')}</span>
          <code
            className="type-mono-small text-text-primary"
            title={version.anchor.hash}
          >
            {shortHash(version.anchor.hash)}
          </code>
        </p>
      ) : null}
      <div className="constitution-history-links flex flex-wrap items-center gap-x-5">
        {row.reading ? (
          <span className="type-label text-text-secondary inline-flex min-h-11 items-center">
            {t('youAreReading')}
          </span>
        ) : (
          <Link
            href={`${constitutionPath}${row.readHref === '?' ? '' : row.readHref}`}
          >
            {t('readThis')}
            <VersionName name={version.name} />
          </Link>
        )}
        {version.actionId ? (
          <GovernanceActionLink id={version.actionId}>
            {t('actionLink')}
            <VersionName name={version.name} />
          </GovernanceActionLink>
        ) : (
          <span className="type-body-small text-text-secondary inline-flex min-h-11 items-center">
            {t('noActionShort')}
          </span>
        )}
        {row.compareWithCurrent && currentId ? (
          <Link href={constitutionCompareHref(version.id, currentId)}>
            {t('compareWithInForce')}
            <VersionName name={version.name} />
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

export function comparisonVersionOptions(
  history: ConstitutionHistory,
  view: ConstitutionView,
  t: ReturnType<typeof useConstitutionReaderTranslations>,
) {
  const items = view.rows.flatMap((row) => {
    const version = history.versions.find(({ id }) => id === row.id);
    return version ? [{ row, version }] : [];
  });
  return items.map(({ row, version }) => {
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
  const items = view.rows.flatMap((row) => {
    const version = history.versions.find(({ id }) => id === row.id);
    return version ? [{ row, version }] : [];
  });
  const options = comparisonVersionOptions(history, view, t);
  const defaults = compareDefaults(history, view);
  return (
    <section aria-labelledby={constitutionHistoryId}>
      <h2 id={constitutionHistoryId} className="cip-anchor type-title-lg">
        {t('historyHead')}
      </h2>
      <p className="text-text-secondary mt-2 mb-5">{t('historyIntro')}</p>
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
