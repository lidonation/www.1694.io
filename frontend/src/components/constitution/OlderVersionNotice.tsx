import { useConstitutionReaderTranslations } from '@/lib/constitutionReaderMessages';
import { Alert } from '@/components/ui/Alert';
import { Link } from '@/components/ui/Link';
import {
  constitutionCompareHref,
  constitutionPath,
} from '@/lib/constitutionReader';
import type { ConstitutionVersion } from '@/lib/constitutionHistory';
import { englishText } from './englishText';

function noticeKeys(interim: boolean, expired: boolean) {
  if (interim) return ['interimBannerT', 'interimBannerB'] as const;
  if (expired) return ['nrBannerT', 'nrBannerB'] as const;
  return ['oldBannerT', 'oldBannerB'] as const;
}

export function OlderVersionNotice({
  version,
  current,
}: {
  version: ConstitutionVersion;
  current?: ConstitutionVersion;
}) {
  const t = useConstitutionReaderTranslations();
  const interim = version.id === 'interim';
  const expired = version.status === 'not_ratified';
  const replaced = version.status === 'replaced';
  if (!interim && !expired && !replaced) return null;
  const [titleKey, bodyKey] = noticeKeys(interim, expired);
  const start = expired ? version.submittedEpoch : version.enteredForceEpoch;
  const end = expired ? version.expiryEpoch : version.leftForceEpoch;
  const description =
    start !== null && end !== null ? (
      t.rich(bodyKey, {
        v: version.name,
        a: start,
        b: end,
        name: englishText,
      })
    ) : (
      <span lang="en">{version.name}</span>
    );
  return (
    <div className="flex flex-col gap-2">
      <Alert
        kind={expired ? 'warning' : 'info'}
        title={t.rich(titleKey, { v: version.name, name: englishText })}
      >
        {description}
      </Alert>
      {current ? (
        <div className="constitution-notice-actions flex flex-wrap gap-x-4 gap-y-2">
          <Link href={constitutionPath}>{t('readInForce')}</Link>
          <Link href={constitutionCompareHref(version.id, current.id)}>
            {t('compareWithInForce')}
          </Link>
        </div>
      ) : null}
    </div>
  );
}
