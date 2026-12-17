'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { ConstitutionDocument } from '@/components/constitution/ConstitutionDocument';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { Modal } from '@/components/ui/Modal';
import { getConstitutionSection } from '@/services/requests/getConstitutionSection';
import '@/components/learn/cip-reader.css';

/**
 * A Constitution citation that opens just the cited section in a popup, so a
 * voter checking an action keeps their place in the checklist and rationale.
 */
export function ConstitutionCitation({
  label,
  versionId,
  from,
  to,
  href,
}: {
  label: string;
  versionId: string;
  from: string;
  to?: string;
  /** The section in the full reader, for when the popup is not enough. */
  href: string;
}) {
  const t = useTranslations('votingCenter.checklist');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const section = useQuery({
    queryKey: ['constitution-section', versionId, from, to ?? null],
    queryFn: ({ signal }) =>
      getConstitutionSection(versionId, from, to, signal),
    enabled: open,
    retry: false,
    staleTime: Infinity,
  });
  const full = href.startsWith('/')
    ? `/${encodeURIComponent(locale)}${href}`
    : href;
  return (
    <Modal
      size="rationale"
      focusTitle
      open={open}
      onOpenChange={setOpen}
      title={label}
      trigger={
        <Button variant="text" type="button">
          {label}
        </Button>
      }
      actions={
        <Link href={full} external>
          {t('sectionOpenFull')}
        </Link>
      }
    >
      {section.isPending ? (
        <p role="status">{t('sectionLoading')}</p>
      ) : section.isError ? (
        <p role="alert">{t('sectionFailed')}</p>
      ) : (
        // The reader's own class keeps its list markers from doubling the numbers.
        <div className="constitution-reader type-body">
          <ConstitutionDocument document={section.data} />
        </div>
      )}
    </Modal>
  );
}
