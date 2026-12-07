import { useFormatter } from 'next-intl';
import { useConstitutionReaderTranslations } from '@/lib/constitutionReaderMessages';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { cx } from '@/components/ui/classes';
import type {
  ConstitutionHistory,
  ConstitutionHistoryRow,
  ConstitutionVersion,
} from '@/lib/constitutionHistory';
import {
  constitutionCompareHref,
  constitutionEpochDate,
  constitutionHistoryId,
  constitutionPath,
  historyLine,
  shortHash,
} from '@/lib/constitutionReader';
import { GovernanceActionLink } from './VersionActions';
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
  const text =
    'e' in line
      ? t(line.key, {
          e: line.e,
          d: format.dateTime(constitutionEpochDate(network, line.e), {
            dateStyle: 'long',
            timeZone: 'UTC',
          }),
        })
      : t(line.key, line);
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

export function VersionHistory({
  history,
  rows,
  currentId,
  textUnavailableId,
  compare,
}: {
  history: ConstitutionHistory;
  rows: ConstitutionHistoryRow[];
  currentId: string | null;
  textUnavailableId?: string;
  compare?: React.ReactNode;
}) {
  const t = useConstitutionReaderTranslations();
  return (
    <section aria-labelledby={constitutionHistoryId}>
      <h2 id={constitutionHistoryId} className="cip-anchor type-title-lg">
        {t('historyHead')}
      </h2>
      <p className="text-text-secondary mt-2 mb-5">{t('historyIntro')}</p>
      {compare}
      <ol className="constitution-list rounded-medium border-border-subtle bg-surface-raised divide-border-subtle divide-y overflow-hidden border">
        {rows.map((row) => {
          const version = history.versions.find(({ id }) => id === row.id);
          return version ? (
            <HistoryItem
              key={row.id}
              version={version}
              row={row}
              network={history.network}
              currentId={currentId}
              textUnavailable={row.id === textUnavailableId}
            />
          ) : null;
        })}
      </ol>
    </section>
  );
}
