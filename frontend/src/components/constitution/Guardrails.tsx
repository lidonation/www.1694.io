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
} from '@/lib/constitutionReader';
import type { ConstitutionDocument } from '@/services/requests/getConstitutionText';
import { CopyHash } from './VersionActions';

export const guardrailsScriptSource =
  'https://github.com/IntersectMBO/cardano-constitution/tree/3d4c0d9cc76ee4a4b02cc9742bd4d92bc408ffe2/cardano-constitution-1';

const card =
  'rounded-medium border-border-subtle bg-surface-raised flex flex-col gap-3 border p-5';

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
      <h3 className="type-title-sm flex items-center gap-2">
        <span className={tone}>
          <Icon name={icon} size={20} />
        </span>
        {title}
      </h3>
      <ul className="type-body-small flex list-disc flex-col gap-2 ps-5">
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
      className="flex flex-col gap-5"
    >
      <div>
        <h2 id={constitutionGuardrailsId} className="cip-anchor type-title-lg">
          {t('guardHead')}
        </h2>
        <p className="text-text-secondary mt-2">{t('guardIntro')}</p>
      </div>
      {hash ? (
        <div className={card}>
          <h3 className="type-title-sm">{t('scriptHead')}</h3>
          <p className="type-body-small">{t('scriptBody')}</p>
          <div className="flex flex-col items-start gap-2">
            <code className="type-mono-small wrap-anywhere">{hash}</code>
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
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
      <div className="constitution-history-links flex flex-wrap items-center gap-x-5">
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
