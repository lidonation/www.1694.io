'use client';

import { liquidScrollTo } from '@/lib/liquidScroll';
import { forwardRef, useId, type ReactNode, type RefObject } from 'react';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { inputBase } from '@/components/ui/classes';
import type { StatusKind } from '@/components/ui/feedback.types';
import { EntityTile } from '@/components/entities/EntityTile';
import { entityStatus, type Writes } from '@/lib/reviewCopy';
import { entityPath } from '@/lib/entityRoutes';
import { entityLogoSource } from '@/services/requests/entityDetails';
import type { ReviewEntity } from '@/services/requests/reviewer';

/** The id the phone's "Go to your decision" link and the panel's heading share. */
export const decisionHeading = 'review-decision';

export type Notice = {
  kind: 'danger' | 'success' | 'warning';
  title: string;
  body: ReactNode;
};

/** A notice that takes focus when it appears, so its words are read at once. */
export const NoticeBox = forwardRef<HTMLDivElement, { notice: Notice }>(
  function NoticeBox({ notice }, ref) {
    return (
      <div ref={ref} tabIndex={-1} data-review-notice={notice.kind}>
        <Alert kind={notice.kind} title={notice.title}>
          {notice.body}
        </Alert>
      </div>
    );
  },
);

/** One part of what the reviewer reads, with the ledger accent (spec 18 section 4). */
export function ReadingSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="border-border-subtle bg-surface-raised rounded-medium gap-space-3 border-s-accent p-space-4 flex min-w-0 flex-col border border-s-[3px]"
    >
      <h2 id={id} className="type-title-sm">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="gap-space-3 grid">
      {rows.map(([label, value]) => (
        <div key={label} className="gap-space-1 flex min-w-0 flex-col">
          <dt className="type-label text-text-secondary">{label}</dt>
          <dd className="type-body wrap-anywhere whitespace-pre-wrap">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The entity beside every item: its tile, kind and whether it is claimed. */
export function EntityFacts({ entity }: { entity: ReviewEntity }) {
  const logo = entity.logo;
  return (
    <ReadingSection title="The entity">
      <div className="gap-space-3 flex items-center">
        <EntityTile
          name={entity.name}
          logoUrl={logo && entityLogoSource(logo.light)}
          darkLogoUrl={logo && entityLogoSource(logo.dark)}
        />
        <div className="flex min-w-0 flex-col">
          <p className="type-body-strong" translate="no">
            {entity.name}
          </p>
          <p className="type-body-small text-text-secondary">
            {entityStatus(entity)}
          </p>
        </div>
      </div>
      <Link href={entityPath(entity.slug)}>View profile</Link>
    </ReadingSection>
  );
}

/** "What this writes": the exact Record entry and the exact words each person reads. */
export function WhatThisWrites({ writes }: { writes: Writes | null }) {
  return (
    <div
      className="bg-surface-sunken rounded-medium gap-space-3 p-space-3 flex flex-col"
      data-review-writes
    >
      <h3 className="type-label">What this writes</h3>
      {writes ? (
        <>
          <div className="gap-space-1 flex flex-col">
            <h4 className="type-caption-strong text-text-secondary">
              In the public Record
            </h4>
            {writes.record.map((entry) => (
              <p key={entry} className="type-body-small" data-review-record>
                {entry}
              </p>
            ))}
            {writes.recordNote ? (
              <p className="type-body-small">{writes.recordNote}</p>
            ) : null}
          </div>
          {writes.told.map(({ who, words }) => (
            <div key={who} className="gap-space-1 flex flex-col">
              <h4 className="type-caption-strong text-text-secondary">{who}</h4>
              <p
                className="type-body-small whitespace-pre-wrap"
                data-review-told
              >
                {words}
              </p>
            </div>
          ))}
        </>
      ) : (
        <p className="type-body-small">
          Choose a decision to see what it writes.
        </p>
      )}
    </div>
  );
}

/** A reason the person decided about reads; its error is its description (spec 18 section 10). */
export function ReasonField({
  id,
  label,
  value,
  onChange,
  error,
  disabled,
  fieldRef,
  limit,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
  fieldRef?: RefObject<HTMLTextAreaElement | null>;
  limit: number;
}) {
  return (
    <Field
      invalid={error ? true : undefined}
      disabled={disabled}
      className="gap-space-2 flex flex-col"
    >
      <FieldLabel className="type-label text-text-primary">{label}</FieldLabel>
      <Textarea
        id={id}
        ref={fieldRef}
        rows={4}
        required
        maxLength={limit}
        value={value}
        aria-invalid={error ? true : undefined}
        onValueChange={onChange}
        className={`${inputBase} rounded-medium px-space-3 py-space-2 h-auto min-h-28 resize-y`}
      />
      {error ? (
        <FieldError match className="type-body-small text-status-danger">
          {error}
        </FieldError>
      ) : (
        <FieldDescription className="type-body-small text-text-secondary">
          Written as you type it. It is not translated.
        </FieldDescription>
      )}
    </Field>
  );
}

export type PanelChoice = { value: string; label: string; description: string };

/**
 * The decision panel, in spec 18's order: the alert, the state, the choices,
 * the reason, What this writes, then Save and Cancel. Once decided it is the
 * read-only record of the decision.
 */
export function DecisionPanel({
  title,
  notice,
  noticeRef,
  state,
  stateLine,
  intro,
  choices,
  children,
  writes,
  save,
  footer,
}: {
  title: string;
  notice?: Notice | null;
  noticeRef?: RefObject<HTMLDivElement | null>;
  state: { kind: StatusKind; label: string };
  stateLine?: string;
  intro?: ReactNode;
  choices?: {
    legend: string;
    value: string;
    onChange: (value: string) => void;
    options: PanelChoice[];
    disabled?: boolean;
  };
  children?: ReactNode;
  writes?: Writes | null;
  save?: {
    label: string;
    pending: boolean;
    onSave: () => void;
    cancelHref: string;
    disabled?: boolean;
  };
  footer?: ReactNode;
}) {
  return (
    <section
      aria-labelledby={decisionHeading}
      className="border-border-subtle bg-surface-raised rounded-medium gap-space-4 lg:sticky-rail p-space-4 flex h-fit min-w-0 flex-col border"
      data-review-panel
    >
      <h2 id={decisionHeading} tabIndex={-1} className="type-title-lg">
        {title}
      </h2>
      {notice ? <NoticeBox ref={noticeRef} notice={notice} /> : null}
      <div className="gap-space-1 flex flex-col items-start">
        <Badge kind={state.kind}>{state.label}</Badge>
        {stateLine ? (
          <p className="type-body-small text-text-secondary">{stateLine}</p>
        ) : null}
      </div>
      {intro ? <div className="type-body">{intro}</div> : null}
      {choices ? (
        <RadioGroup
          label={choices.legend}
          value={choices.value}
          onValueChange={choices.onChange}
          disabled={choices.disabled}
          options={choices.options}
        />
      ) : null}
      {children}
      {writes !== undefined ? <WhatThisWrites writes={writes} /> : null}
      {save ? (
        <div className="gap-space-3 flex flex-wrap items-center">
          <Button
            type="button"
            pending={save.pending}
            pendingLabel="Saving…"
            disabled={save.disabled}
            onClick={save.onSave}
          >
            {save.label}
          </Button>
          <Button variant="text" href={save.cancelHref}>
            Cancel
          </Button>
        </div>
      ) : null}
      {footer}
    </section>
  );
}

/** The item's page: what to read, then the decision; the panel comes last on a phone. */
export function ItemLayout({
  title,
  state,
  meta,
  notice,
  noticeRef,
  reading,
  panel,
}: {
  title: string;
  state: { kind: StatusKind; label: string };
  meta: ReactNode;
  notice?: Notice | null;
  noticeRef?: RefObject<HTMLDivElement | null>;
  reading: ReactNode;
  panel: ReactNode;
}) {
  return (
    <div className="gap-space-5 flex min-w-0 flex-col">
      {notice ? <NoticeBox ref={noticeRef} notice={notice} /> : null}
      <header className="gap-space-2 flex flex-col items-start">
        <h1 className="type-title-xl" translate="no">
          {title}
        </h1>
        <Badge kind={state.kind}>{state.label}</Badge>
        <p className="type-body-small text-text-secondary">{meta}</p>
        <a
          href={`#${decisionHeading}`}
          className="text-action-primary type-body underline lg:hidden"
          onClick={(event) => {
            const heading = document.getElementById(decisionHeading);
            if (!heading) return;
            event.preventDefault();
            liquidScrollTo(heading, { focus: true });
          }}
        >
          Go to your decision
        </a>
      </header>
      <div className="gap-space-5 grid min-w-0 lg:grid-cols-[minmax(0,720fr)_minmax(0,432fr)]">
        <div className="gap-space-4 flex min-w-0 flex-col">{reading}</div>
        {panel}
      </div>
    </div>
  );
}

/** A danger alert that links to the field it is about (spec 18 section 10). */
export function FieldNotice({
  body,
  fieldId,
}: {
  body: string;
  fieldId: string;
}) {
  return (
    <>
      {body}{' '}
      <a
        href={`#${fieldId}`}
        className="underline"
        onClick={(event) => {
          event.preventDefault();
          const field = document.getElementById(fieldId);
          if (field) liquidScrollTo(field, { block: 'center', focus: true });
        }}
      >
        Go to the field
      </a>
    </>
  );
}
