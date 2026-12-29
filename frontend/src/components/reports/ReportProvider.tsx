'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { ReportForm } from './ReportForm';
import { useReport } from './useReport';

const ReportContext = createContext<((opener: HTMLElement) => void) | null>(
  null,
);

/** One drawer and one draft for every report button on the page. */
export function ReportProvider({ children }: { children: ReactNode }) {
  const t = useTranslations('footer.contribution.feedback');
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement>(null);
  const report = useReport();
  const latest = useRef(report);
  useEffect(() => {
    latest.current = report;
  });
  const openFrom = useMemo(
    () => (element: HTMLElement) => {
      opener.current = element;
      latest.current.open();
      setOpen(true);
    },
    [],
  );
  return (
    <ReportContext value={openFrom}>
      {children}
      <Modal
        size="drawer"
        title={t('action')}
        open={open}
        onOpenChange={setOpen}
        finalFocus={() => opener.current}
      >
        <ReportForm report={report} />
      </Modal>
    </ReportContext>
  );
}

export function ReportButton({ fullWidth }: { fullWidth?: boolean }) {
  const t = useTranslations('footer.contribution.feedback');
  const open = useContext(ReportContext);
  return (
    <div className="[&>button]:py-space-2 [&>button]:h-auto [&>button]:min-h-11 [&>button]:max-w-full [&>button]:whitespace-normal">
      <Button
        type="button"
        aria-haspopup="dialog"
        fullWidth={fullWidth}
        onClick={(event) => open?.(event.currentTarget)}
      >
        {t('action')}
      </Button>
    </div>
  );
}
