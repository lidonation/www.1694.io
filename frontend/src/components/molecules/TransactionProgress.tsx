import { useTranslations } from 'next-intl';
import { Icon } from '../ui/Icon';

export function TransactionProgress() {
  const t = useTranslations('transactionResult');
  return (
    <ol aria-label={t('progress')} className="flex flex-col gap-3">
      {(['signed', 'sent', 'waiting'] as const).map((step) => (
        <li
          key={step}
          aria-current={step === 'waiting' ? 'step' : undefined}
          className="flex items-center gap-3"
        >
          <span
            className={
              step === 'waiting'
                ? 'inline-flex motion-safe:animate-spin'
                : 'inline-flex'
            }
          >
            <Icon
              name={step === 'waiting' ? 'loader-circle' : 'circle-check'}
              size={20}
            />
          </span>
          <span>{t(step)}</span>
        </li>
      ))}
    </ol>
  );
}
