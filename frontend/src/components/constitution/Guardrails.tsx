import type { ReactNode } from 'react';
import { useConstitutionReaderTranslations } from '@/lib/constitutionReaderMessages';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Link } from '@/components/ui/Link';
import type {
  ConstitutionHistory,
  ConstitutionVersion,
} from '@/lib/constitutionHistory';
import {
  appendixOneSlug,
  constitutionGuardrailsId,
  guardrailsScriptSince,
  guardrailsScriptSource,
} from '@/lib/constitutionReader';
import type { ConstitutionDocument } from '@/services/requests/getConstitutionText';
import { CopyHash } from './VersionActions';

const card =
  'rounded-medium border-border-subtle bg-surface-raised flex flex-col gap-space-3 border p-space-5';

function GuardCard({
  icon,
  tone,
  title,
  children,
}: {
  icon: IconName;
  tone: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className={card}>
      <h3 className="type-title-sm gap-space-2 flex items-center">
        <span className={tone}>
          <Icon name={icon} size={20} />
        </span>
        {title}
      </h3>
      <ul className="type-body-small gap-space-2 ps-space-5 flex list-disc flex-col">
        {children}
      </ul>
    </div>
  );
}

/** Guardrails (spec 13 §5); the script card needs the version's script hash. */
export function Guardrails({
  history,
  version,
  document,
}: {
  history?: ConstitutionHistory;
  version?: ConstitutionVersion;
  document?: ConstitutionDocument | null;
}) {
  const t = useConstitutionReaderTranslations();
  const hash = version?.guardrailsScriptHash;
  const since =
    history && version ? guardrailsScriptSince(history, version) : null;
  const appendix = appendixOneSlug(document);
  return (
    <section
      aria-labelledby={constitutionGuardrailsId}
      className="gap-space-5 flex flex-col"
    >
      <div>
        <h2 id={constitutionGuardrailsId} className="cip-anchor type-title-lg">
          {t('guardHead')}
        </h2>
        <p className="text-text-secondary mt-space-2">{t('guardIntro')}</p>
      </div>
      {hash ? (
        <div className={card}>
          <h3 className="type-title-sm">{t('scriptHead')}</h3>
          <p className="type-body-small">{t('scriptBody')}</p>
          <div className="gap-space-2 flex flex-col items-start">
            <code lang="en" className="type-mono-small wrap-anywhere">
              {hash}
            </code>
            <CopyHash
              key={hash}
              hash={hash}
              label={t('copyScript')}
              failedLabel={t('copyScriptFailed')}
            />
          </div>
          {since ? (
            <p className="type-body-small text-text-secondary">
              {t('scriptSince', { e: since.epoch })}
              {since.keptByAll ? ` ${t('scriptKept')}` : null}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="gap-space-4 grid grid-cols-1 md:grid-cols-2">
        <GuardCard
          icon="circle-check"
          tone="text-status-success"
          title={t('checkedHead')}
        >
          <li>{t('checked1')}</li>
          <li>{t('checked2')}</li>
        </GuardCard>
        <GuardCard icon="users" tone="text-status-info" title={t('judgedHead')}>
          <li>{t('judged1')}</li>
          <li>{t('judged2')}</li>
          <li>{t('judged3')}</li>
        </GuardCard>
      </div>
      <div className="constitution-history-links gap-x-space-5 flex flex-wrap items-center">
        {appendix ? (
          <Link href={`#${appendix}`}>{t('readAppendix')}</Link>
        ) : null}
        <Link href={guardrailsScriptSource} external>
          {t('scriptSource')}
        </Link>
      </div>
    </section>
  );
}
