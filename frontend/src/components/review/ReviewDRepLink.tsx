'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { handleDRepId } from '@/lib/handleDRepId';
import { longDate } from '@/lib/reviewCopy';
import {
  reviewConflict,
  reviewNotFound,
  type ReviewEntity,
} from '@/services/requests/reviewer';
import {
  drepLinkSchema,
  linkReviewEntityDRep,
  type DRepLinkDraft,
} from '@/services/requests/reviewEntities';
import { ReasonField, WhatThisWrites } from './ReviewParts';

const errors: Record<keyof DRepLinkDraft, string> = {
  drepId: 'Enter a DRep ID that starts with drep1.',
  evidenceUrl: 'Enter a full https:// address.',
  statement: 'Write what the source says, without control characters.',
};

function failureText(error: unknown) {
  if (reviewNotFound(error))
    return 'No DRep with this ID was found on this network. Check the ID.';
  if (reviewConflict(error))
    return 'This DRep is already linked to an entity. Unlink it there first.';
  return 'Nothing has changed. What you wrote is kept. Try again.';
}

/** Links a DRep to the entity on the evidence the reviewer names (#838). */
export function ReviewDRepLink({
  entity,
  finalFocus,
  onClose,
  onSaved,
}: {
  entity: ReviewEntity;
  finalFocus: () => HTMLElement | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<DRepLinkDraft>({
    drepId: '',
    statement: '',
    evidenceUrl: '',
  });
  const [invalid, setInvalid] = useState<(keyof DRepLinkDraft)[]>([]);
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const active = new AbortController();
    controller.current = active;
    return () => active.abort();
  }, []);
  const update = (key: keyof DRepLinkDraft, value: string) => {
    setDraft((old) => ({ ...old, [key]: value }));
    setInvalid((old) => old.filter((field) => field !== key));
  };
  const error = (key: keyof DRepLinkDraft) =>
    invalid.includes(key) ? errors[key] : undefined;
  const save = async () => {
    if (savingRef.current) return;
    const parsed = drepLinkSchema.safeParse(draft);
    if (!parsed.success) {
      const fields = parsed.error.issues.map(
        ({ path }) => path[0] as keyof DRepLinkDraft,
      );
      setInvalid(fields);
      form.current
        ?.querySelector<HTMLElement>(
          `[data-field="${fields[0]}"] :is(input, textarea)`,
        )
        ?.focus();
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setFailure('');
    try {
      await linkReviewEntityDRep(entity.id, draft, controller.current?.signal);
      onSaved();
    } catch (e) {
      if (controller.current?.signal.aborted) return;
      setFailure(failureText(e));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const typedId = draft.drepId.trim();
  // The Record keeps the CIP-129 form, whichever spelling was entered.
  const recordId = handleDRepId(typedId) ?? typedId;
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !savingRef.current) onClose();
      }}
      finalFocus={finalFocus}
      title={`Link a DRep to ${entity.name}`}
      focusTitle
      size="preferences"
      dismissible={!saving}
      hideCloseButton={saving}
      actions={
        <>
          <Button
            pending={saving}
            pendingLabel="Saving…"
            onClick={() => void save()}
          >
            Link DRep
          </Button>
          <Button variant="secondary" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <form
        ref={form}
        noValidate
        className="gap-space-4 py-space-2 flex flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <p>
          The source must be one the organisation controls, such as its own site
          or repository, and it must give this DRep ID.
        </p>
        {failure && (
          <Alert kind="danger" title="Your change was not saved">
            {failure}
          </Alert>
        )}
        <div data-field="drepId">
          <Field
            label="DRep ID"
            name="drepId"
            maxLength={128}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            value={draft.drepId}
            onValueChange={(value) => update('drepId', value)}
            disabled={saving}
            error={error('drepId')}
            description="drep1…"
          />
        </div>
        <div data-field="evidenceUrl">
          <Field
            label="Address of the source"
            name="evidenceUrl"
            type="url"
            maxLength={2000}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            value={draft.evidenceUrl}
            onValueChange={(value) => update('evidenceUrl', value)}
            disabled={saving}
            error={error('evidenceUrl')}
            description="https://"
          />
        </div>
        <div data-field="statement">
          <ReasonField
            id="entity-review-drep-statement"
            label="What the source says (kept private)"
            value={draft.statement}
            onChange={(value) => update('statement', value)}
            error={error('statement')}
            disabled={saving}
            limit={5000}
          />
        </div>
        <WhatThisWrites
          writes={{
            record: [
              `${longDate(new Date())} · DRep ${recordId || '…'} linked to this entity · By Lido Nation`,
            ],
            told: [],
          }}
        />
      </form>
    </Modal>
  );
}
