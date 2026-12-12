'use client';

import { useTranslations } from 'next-intl';
import { Icon } from './Icon';

export function ExternalMark() {
  const t = useTranslations('ui');
  return (
    <>
      <Icon name="arrow-up-right" size={16} />
      <span className="sr-only"> ({t('opensInNewTab')})</span>
    </>
  );
}
