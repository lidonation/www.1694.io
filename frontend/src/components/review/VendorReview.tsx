'use client';

import { useEffect, useRef, useState } from 'react';
import { useAsyncOptions } from '@ui-sdk/react/async-options';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxStatus,
} from '@ui-sdk/react/combobox';
import { Button } from '@/components/ui/Button';
import { RadioGroup } from '@/components/ui/RadioGroup';
import {
  cx,
  fieldOption,
  fieldPopup,
  inputBase,
} from '@/components/ui/classes';
import { matchTarget, vendorWrites } from '@/lib/matchCopy';
import { kindLabel, longDate } from '@/lib/reviewCopy';
import { listReviewEntities } from '@/services/requests/reviewEntities';
import {
  ReviewError,
  reviewConflict,
  reviewNotFound,
} from '@/services/requests/reviewer';
import {
  decideTreasuryVendor,
  type TreasuryMatch,
  type TreasuryMatchState,
} from '@/services/requests/treasuryMatches';
import {
  FieldNotice,
  NoticeBox,
  ReasonField,
  WhatThisWrites,
  type Notice,
} from './ReviewParts';

/** Who received the money, and how far that is checked. */
export function VendorFacts({ row }: { row: TreasuryMatch }) {
  const { vendorName, vendorEvidence, vendorReviewer, vendorReviewedOn } = row;
  if (!vendorName && !vendorReviewer)
    return row.reviewer && row.instanceId ? (
      <p className="type-body-small">Vendor: nobody has looked yet</p>
    ) : null;
  return (
    <div className="gap-space-1 flex min-w-0 flex-col">
      <p className="type-body-small">
        {vendorReviewer ? 'Vendor: ' : 'Suggested vendor, not public: '}
        {vendorName ? <span translate="no">{vendorName}</span> : 'none found'}
      </p>
      {vendorEvidence ? (
        <p className="type-body-small whitespace-pre-wrap" translate="no">
          {vendorEvidence}
        </p>
      ) : null}
      {vendorReviewer && vendorReviewedOn ? (
        <p className="type-caption text-text-secondary">
          Vendor by <span translate="no">{vendorReviewer}</span>,{' '}
          {longDate(vendorReviewedOn)}
        </p>
      ) : null}
    </div>
  );
}

type Entity = { slug: string; name: string };

const searchEntities = async (
  query: string,
  { signal }: { signal: AbortSignal },
) =>
  (await listReviewEntities(query.trim(), 1, signal)).data.map(
    ({ entity }) => ({
      value: entity.slug,
      label: entity.name,
      detail: kindLabel(entity.kind),
    }),
  );

function EntityField({
  id,
  value,
  onChange,
  error,
  disabled,
}: {
  id: string;
  value: Entity | null;
  onChange: (entity: Entity | null) => void;
  error?: string;
  disabled: boolean;
}) {
  const found = useAsyncOptions(searchEntities, {
    debounce: 250,
    immediate: true,
  });
  const nameOf = (slug: string) =>
    found.items.find((item) => item.value === slug)?.label ??
    (value?.slug === slug ? value.name : slug);
  return (
    <div className="gap-space-2 flex min-w-0 flex-col">
      <Combobox
        items={found.items}
        filter={false}
        status={found.status}
        disabled={disabled}
        itemToLabel={nameOf}
        value={value?.slug ?? null}
        onValueChange={(slug) =>
          onChange(
            typeof slug === 'string' ? { slug, name: nameOf(slug) } : null,
          )
        }
        // Choosing or closing puts a name back in the field, so the next list starts from all.
        onQueryChange={(query, { reason }) =>
          found.setQuery(reason === 'input-change' ? query : '')
        }
      >
        <ComboboxLabel className="type-label text-text-primary">
          Organisation
        </ComboboxLabel>
        <ComboboxInput
          id={id}
          required
          maxLength={200}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-help`}
          className={cx(inputBase, 'rounded-medium px-space-3')}
        />
        <ComboboxContent className={fieldPopup}>
          <ComboboxStatus className="type-caption text-text-secondary px-space-3 py-space-1">
            {(state) =>
              state.status === 'error'
                ? 'We could not search the registry. Try again.'
                : state.loading
                  ? 'Searching…'
                  : null
            }
          </ComboboxStatus>
          <ComboboxEmpty className="type-body-small text-text-secondary px-space-3 py-space-2 hidden data-empty:block">
            {(state) =>
              state.empty && !state.loading && found.status !== 'error'
                ? 'No entity has this name.'
                : null
            }
          </ComboboxEmpty>
          <ComboboxList>
            {found.items.map((item) => (
              <ComboboxItem
                key={item.value}
                value={item.value}
                label={item.label}
                className={fieldOption}
              >
                <span translate="no">{item.label}</span>
                <span className="type-caption text-text-secondary">
                  {item.detail}, <span translate="no">{item.value}</span>
                </span>
              </ComboboxItem>
            ))}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <p
        id={`${id}-help`}
        className={cx(
          'type-body-small',
          error ? 'text-status-danger' : 'text-text-secondary',
        )}
      >
        {error ??
          'Search the registry by name. One that is not there has to be added first.'}
      </p>
    </div>
  );
}

/** Accepts the suggested vendor, names another entity, or records that none was found (#940). */
export function VendorReview({
  actionId,
  row,
  revision,
  locked,
  onPending,
  onSaved,
  onReopen,
  onDenied,
}: {
  actionId: string;
  row: TreasuryMatch;
  /** The revision the page was opened with, shared with the match form. */
  revision: string;
  locked: boolean;
  onPending: (pending: boolean) => void;
  onSaved: (state: TreasuryMatchState) => void;
  onReopen: () => Promise<boolean>;
  onDenied: () => void;
}) {
  const target = matchTarget(row);
  const id = `review-vendor-${row.instanceId}-${row.projectId ?? 'contract'}`;
  const fields = { entity: `${id}-entity`, evidence: `${id}-evidence` };
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<'' | 'entity' | 'none'>('');
  const [entity, setEntity] = useState<Entity | null>(null);
  const [evidence, setEvidence] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [stale, setStale] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const busy = useRef(false);
  const noticeRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => noticeRef.current?.focus(), [notice]);
  useEffect(() => {
    if (moved.current) (open ? heading : opener).current?.focus();
    moved.current = false;
  }, [open]);

  const start = () => {
    const held = row.vendorName && row.vendorSlug;
    setChoice(held ? 'entity' : row.vendorReviewer ? 'none' : '');
    setEntity(held ? { slug: row.vendorSlug!, name: row.vendorName! } : null);
    setEvidence(row.vendorEvidence ?? '');
    setErrors({});
    setNotice(null);
    moved.current = true;
    setOpen(true);
  };
  const close = () => {
    moved.current = true;
    setOpen(false);
  };

  async function save() {
    if (busy.current || stale) return;
    if (!choice)
      return setNotice({
        kind: 'danger',
        title: 'Choose an answer',
        body: 'Say whether you know the vendor before you save. Nothing was sent.',
      });
    const found: Record<string, string> = {};
    if (choice === 'entity' && !entity)
      found[fields.entity] = 'Choose an organisation from the list.';
    if (!evidence.trim())
      found[fields.evidence] =
        choice === 'none'
          ? 'Write where you looked.'
          : 'Write how you know. It is kept with the vendor.';
    setErrors(found);
    const [first] = Object.entries(found);
    if (first)
      return setNotice({
        kind: 'danger',
        title: 'Something is missing',
        body: <FieldNotice body={first[1]} fieldId={first[0]} />,
      });
    const progress = (now: boolean) => {
      busy.current = now;
      setPending(now);
      onPending(now);
    };
    progress(true);
    setNotice(null);
    try {
      const state = await decideTreasuryVendor(actionId, {
        instanceId: row.instanceId!,
        projectId: row.projectId,
        vendor: choice === 'entity' ? entity!.slug : null,
        evidence: evidence.trim(),
        revision,
      });
      progress(false);
      close();
      onSaved(state);
    } catch (error) {
      progress(false);
      if (reviewConflict(error)) {
        setStale(true);
        return setNotice({
          kind: 'warning',
          title: 'Someone else changed this match',
          body: 'It changed after you opened it, so nothing you wrote was saved. Open the current match and decide again.',
        });
      }
      if (error instanceof ReviewError && error.refusal)
        return setNotice({
          kind: 'danger',
          title: 'This vendor was refused',
          body: `${error.refusal} Nothing was saved.`,
        });
      if (reviewNotFound(error)) return onDenied();
      setNotice({
        kind: 'danger',
        title: 'The vendor was not saved',
        body: 'Nothing changed. Your choice and your words are kept here. Try again.',
      });
    }
  }
  async function reopen() {
    if (await onReopen()) return;
    setNotice({
      kind: 'danger',
      title: 'We could not load the current match',
      body: 'Nothing was changed. Try again.',
    });
  }

  if (!open)
    return (
      <Button
        ref={opener}
        variant="secondary"
        disabled={locked}
        onClick={start}
      >
        {`${row.vendorReviewer ? 'Change' : 'Review'} the vendor of ${target}`}
      </Button>
    );
  const disabled = pending || stale || locked;
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="border-border-subtle rounded-medium gap-space-4 p-space-3 flex w-full min-w-0 flex-col border"
    >
      <h3
        id={`${id}-title`}
        ref={heading}
        tabIndex={-1}
        className="type-title-sm"
      >
        Vendor of <span translate="no">{target}</span>
      </h3>
      {notice ? <NoticeBox ref={noticeRef} notice={notice} /> : null}
      <RadioGroup
        label="Who received the money"
        value={choice}
        disabled={disabled}
        onValueChange={(value) => {
          setChoice(value as 'entity' | 'none');
          setErrors({});
          setNotice(null);
        }}
        options={[
          {
            value: 'entity',
            label: 'An organisation in the registry',
            description: 'The action page names it.',
          },
          {
            value: 'none',
            label: 'No vendor was found',
            description: 'Write where you looked.',
          },
        ]}
      />
      {choice === 'entity' ? (
        <EntityField
          id={fields.entity}
          value={entity}
          onChange={(next) => {
            setEntity(next);
            setErrors({});
          }}
          error={errors[fields.entity]}
          disabled={disabled}
        />
      ) : null}
      <ReasonField
        id={fields.evidence}
        label="How you know the vendor (kept private)"
        value={evidence}
        limit={5000}
        disabled={disabled}
        error={errors[fields.evidence]}
        onChange={(value) => {
          setEvidence(value);
          setErrors({});
        }}
      />
      <WhatThisWrites
        writes={
          choice
            ? vendorWrites(
                choice === 'entity' ? (entity?.name ?? '…') : null,
                Boolean(row.projectId),
              )
            : null
        }
      />
      <div className="gap-space-3 flex flex-wrap items-center">
        {stale ? (
          <Button variant="secondary" onClick={() => void reopen()}>
            Open the current match
          </Button>
        ) : (
          <>
            <Button
              type="button"
              pending={pending}
              pendingLabel="Saving…"
              disabled={locked}
              onClick={() => void save()}
            >
              Save vendor
            </Button>
            <Button variant="text" disabled={pending} onClick={close}>
              Close
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
