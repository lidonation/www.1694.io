'use client';
import { useState, type ReactNode } from 'react';
import { useLocale } from 'next-intl';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { ActionId } from '@/components/governance/ActionId';
import { cx, focusRing } from '@/components/ui/classes';
import { toggleOnActivationKey } from '@/components/ui/collapsibleKeys';
import { Link } from '@/components/ui/Link';
import { evidenceLink } from '@/lib/governanceActionAnchor';
import {
  type MilestoneText,
  type MilestoneState,
  type ProjectEvidence,
} from '@/lib/treasuryTracking';
import { longDateValue } from '@/lib/valueFormatters';
import { useTrackingTranslations } from './useTrackingTranslations';

/** Vendors and administrators wrote it: words only, in whatever language. */
function Published({ children }: { children: string | null }) {
  const t = useTrackingTranslations();
  if (!children)
    return <p className="text-text-secondary">{t('evidence.nonePublished')}</p>;
  return (
    <p
      className="wrap-anywhere whitespace-pre-line"
      dir="auto"
      lang="und"
      translate="no"
    >
      {children}
    </p>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="gap-space-1 flex min-w-0 flex-col">
      <dt className="type-label">{label}</dt>
      <dd className="gap-space-2 flex min-w-0 flex-col">{children}</dd>
    </div>
  );
}

/** Dates are UTC days, as on the milestone's own row. */
function When({
  kind,
  date,
}: {
  kind: 'submitted' | 'approved' | 'rejected';
  date: string;
}) {
  const t = useTrackingTranslations();
  const locale = useLocale();
  return (
    <p className="text-text-secondary">
      {t.rich(`evidence.${kind}`, {
        date: () => <time dateTime={date}>{longDateValue(date, locale)}</time>,
      })}
    </p>
  );
}

function EvidenceFile({
  label,
  url,
}: MilestoneText['submissions'][number]['files'][number]) {
  const t = useTrackingTranslations();
  const href = evidenceLink(url);
  const name = label ? (
    <span className="wrap-anywhere" dir="auto" lang="und" translate="no">
      {label}
    </span>
  ) : (
    t('evidence.file')
  );
  return href ? (
    <Link inline external href={href}>
      {name}
    </Link>
  ) : (
    name
  );
}

function PauseFacts({
  text: { pauseReason, pauseResolution, resumeReason },
  paused,
}: {
  text: MilestoneText;
  paused: boolean;
}) {
  const t = useTrackingTranslations();
  return (
    <>
      {(paused || pauseReason) && (
        <Fact label={t(paused ? 'evidence.pause' : 'evidence.earlierPause')}>
          <Published>{pauseReason}</Published>
        </Fact>
      )}
      {pauseResolution && (
        <Fact label={t('evidence.toResume')}>
          <Published>{pauseResolution}</Published>
        </Fact>
      )}
      {/* While it is paused, this would be about an older pause. */}
      {!paused && resumeReason && (
        <Fact label={t('evidence.resumed')}>
          <Published>{resumeReason}</Published>
        </Fact>
      )}
    </>
  );
}

function MilestoneFacts({
  text,
  paused,
}: {
  text: MilestoneText;
  paused: boolean;
}) {
  const t = useTrackingTranslations();
  const { description, submissions, approvals, evidenceRequired } = text;
  return (
    <dl className="gap-space-3 flex min-w-0 flex-col">
      <PauseFacts text={text} paused={paused} />
      {description && (
        <Fact label={t('evidence.description')}>
          <Published>{description}</Published>
        </Fact>
      )}
      <Fact label={t('evidence.criteria')}>
        <Published>{text.acceptanceCriteria}</Published>
      </Fact>
      <Fact label={t('evidence.evidence')}>
        {submissions.map((submission, i) => (
          <div key={i} className="gap-space-1 flex min-w-0 flex-col">
            <When kind="submitted" date={submission.date} />
            {submission.description && (
              <Published>{submission.description}</Published>
            )}
            {submission.files.length > 0 && (
              <ul className="gap-space-1 flex min-w-0 flex-col">
                {submission.files.map((file, j) => (
                  <li key={j}>
                    <EvidenceFile {...file} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {!submissions.length &&
          (evidenceRequired ? (
            <Published>{null}</Published>
          ) : (
            <p>{t('evidence.notRequired')}</p>
          ))}
      </Fact>
      <Fact label={t('evidence.approvals')}>
        {approvals.map(({ decision, date, signerKeyHash, reason }, i) => (
          <div key={i} className="gap-space-1 flex min-w-0 flex-col">
            <When
              kind={decision === 'Approved' ? 'approved' : 'rejected'}
              date={date}
            />
            {reason && <Published>{reason}</Published>}
            <div className="gap-x-space-2 flex min-w-0 flex-wrap items-center">
              {t('evidence.signer')}
              <ActionId
                id={signerKeyHash}
                displayId={`${signerKeyHash.slice(0, 8)}…${signerKeyHash.slice(-8)}`}
                copyLabel={t('evidence.copySigner')}
              />
            </div>
          </div>
        ))}
        {!approvals.length && <Published>{null}</Published>}
      </Fact>
    </dl>
  );
}

/** What Sundae publishes about one milestone: agreed, handed in and decided. */
export function MilestoneRecord({
  evidence,
  position,
  state,
}: {
  /** Null or undefined when Sundae could not be read. */
  evidence: ProjectEvidence | null | undefined;
  position: number;
  state: MilestoneState;
}) {
  const t = useTrackingTranslations();
  const locale = useLocale();
  if (!evidence) return <p>{t('evidence.unavailable')}</p>;
  const text = evidence.milestones.find((m) => m.position === position);
  return (
    <>
      <p className="type-caption text-text-secondary">
        {t.rich('evidence.source', {
          date: () => (
            <time dateTime={evidence.readAt}>
              {longDateValue(evidence.readAt, locale)}
            </time>
          ),
        })}
      </p>
      {text ? (
        <MilestoneFacts text={text} paused={state === 'paused'} />
      ) : (
        <p>{t('evidence.nothing')}</p>
      )}
    </>
  );
}

/** What Sundae publishes about one milestone, closed until a reader asks for it. */
export function MilestoneEvidence({
  evidence,
  position,
  name,
  state,
}: {
  evidence: ProjectEvidence | null | undefined;
  position: number;
  name: string;
  state: MilestoneState;
}) {
  const t = useTrackingTranslations();
  const [open, setOpen] = useState(false);
  const paused = state === 'paused';
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="w-full min-w-0 basis-full"
    >
      <CollapsibleTrigger
        className={cx(
          'type-label text-action-primary gap-space-2 flex min-h-11 items-center text-start',
          focusRing,
        )}
        onKeyDown={toggleOnActivationKey(setOpen)}
      >
        <span>
          {t(paused ? 'evidence.showPaused' : 'evidence.show')}{' '}
          <span className="sr-only" translate="no">
            {name}
          </span>
        </span>
        <span aria-hidden="true">{open ? '⌃' : '⌄'}</span>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="type-body-small bg-surface-sunken rounded-medium p-space-4 gap-space-3 flex min-w-0 flex-col">
          <MilestoneRecord
            evidence={evidence}
            position={position}
            state={state}
          />
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
