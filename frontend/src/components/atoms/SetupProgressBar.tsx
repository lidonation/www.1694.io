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
      className="border-border-subtle px-space-4 py-space-4 w-full border-b"
    >
      <ol className="text-text-secondary gap-space-4 mx-auto flex max-w-3xl flex-wrap items-center">
        {STEPS.map((step) => (
          <li
            key={step.number}
            aria-current={active === step.number ? 'step' : undefined}
            className="type-label aria-[current=step]:text-action-primary gap-space-2 flex items-center"
          >
            <span className="border-border-control rounded-pill flex h-8 w-8 items-center justify-center border">
              {step.number}
            </span>
            {t(step.number === 1 ? 'edit' : 'reviewPublish')}
            {step.number === 1 && (
              <span aria-hidden="true" className="ms-space-2">
                →
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
