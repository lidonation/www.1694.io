'use client';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';

export const STEPS = [
  { number: 1, label: 'Edit' },
  { number: 2, label: 'Review and publish' },
] as const;

export default function SetupProgressBar() {
  const t = useTranslations('profileEdit');
  const pathname = usePathname();
  const active = /\/(step4|hosting)$/.test(pathname) ? 2 : 1;
  return (
    <nav
      aria-label={t('progress')}
      className="border-border-subtle w-full border-b px-4 py-4"
    >
      <ol className="text-text-secondary mx-auto flex max-w-3xl flex-wrap items-center gap-4">
        {STEPS.map((step) => (
          <li
            key={step.number}
            aria-current={active === step.number ? 'step' : undefined}
            className="type-label aria-[current=step]:text-action-primary flex items-center gap-2"
          >
            <span className="border-border-control flex h-8 w-8 items-center justify-center rounded-full border">
              {step.number}
            </span>
            {t(step.number === 1 ? 'edit' : 'reviewPublish')}
            {step.number === 1 && (
              <span aria-hidden="true" className="ms-2">
                →
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
