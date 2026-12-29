import type { ReactNode } from 'react';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { cx } from '@/components/ui/classes';
import './cip-reader.css';

export function ReaderFrame({
  breadcrumbs,
  title,
  lead,
  leadLang,
  header,
  source,
  contents,
  children,
  className,
}: {
  breadcrumbs: Parameters<typeof Breadcrumbs>[0]['items'];
  title: string;
  lead: string;
  leadLang?: string;
  header?: ReactNode;
  source?: ReactNode;
  contents?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('cip-reader', className)}>
      <div className="cip-head gap-space-4 flex flex-col">
        <Breadcrumbs items={breadcrumbs} />
        <h1 className="type-title-xl text-text-primary">{title}</h1>
        <p className="type-body-large text-text-secondary" lang={leadLang}>
          {lead}
        </p>
        {header}
      </div>
      {source}
      {contents}
      <div className="cip-body type-body text-text-primary">{children}</div>
    </div>
  );
}
