'use client';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { draftOwner } from '@/lib/accountDrafts';
import { buildProfileDocument } from '@/lib/metadataProcessor';
import { profileFormFields } from '@/lib/profileForm';
import type { FieldValues, UseFormWatch } from 'react-hook-form';
import {
  loadProfileDraft,
  markProfileDraftUnchanged,
  markProfileDraftUnsaved,
  profileDraftSnapshot,
  retireProfileDraft,
  saveProfileDraft,
  subscribeProfileDrafts,
  type ProfileDraftScope,
  type ProfileDraftValues,
} from '@/lib/profileDraft';

/**
 * The signed-in account's draft for one DRep. The scope is captured at mount:
 * the wallet context is remounted for each identity, so a render after an
 * account change can neither read nor write the next account's draft.
 */
export function useProfileDraft(drepId?: string | null) {
  const scope = useMemo<ProfileDraftScope | null>(() => {
    const owner = draftOwner();
    return owner && drepId ? { ...owner, drepId } : null;
  }, [drepId]);
  const snapshot = useSyncExternalStore(
    subscribeProfileDrafts,
    () => profileDraftSnapshot(scope),
    () => profileDraftSnapshot(null),
  );
  useEffect(() => {
    if (scope) void loadProfileDraft(scope);
  }, [scope]);
  const actions = useMemo(
    () => ({
      save: (input: Parameters<typeof saveProfileDraft>[1]) =>
        scope ? saveProfileDraft(scope, input) : Promise.resolve(null),
      retire: () =>
        scope ? retireProfileDraft(scope) : Promise.resolve(false),
      markUnsaved: () => {
        if (scope) markProfileDraftUnsaved(scope);
      },
      markUnchanged: () => {
        if (scope) markProfileDraftUnchanged(scope);
      },
    }),
    [scope],
  );
  return { ...snapshot, ready: !scope || snapshot.loaded, ...actions };
}

/** Marks the draft unsaved whenever the person edits the form. */
export function useMarkUnsavedOnChange<T extends FieldValues>(
  watch: UseFormWatch<T>,
  markUnsaved: () => void,
) {
  useEffect(() => {
    const subscription = watch((_values, { type }) => {
      if (type === 'change') markUnsaved();
    });
    return () => subscription.unsubscribe();
  }, [watch, markUnsaved]);
}

/**
 * The picture the details form opens with: the draft's own file when it keeps
 * one, otherwise the stored or published address. Null until the draft loads.
 */
export function useProfileFormPicture(
  stored: { values: ProfileDraftValues; image?: Blob } | null,
  published: ProfileDraftValues,
  ready: boolean,
): string | null {
  const image = ready ? stored?.image : undefined;
  const objectUrl = useMemo(
    () => (image ? URL.createObjectURL(image) : null),
    [image],
  );
  useEffect(
    () => () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    },
    [objectUrl],
  );
  if (!ready) return null;
  return (
    objectUrl ??
    (profileFormFields(stored?.values ?? published).imageUrl || null)
  );
}

type ProfileDocument = Awaited<
  ReturnType<typeof buildProfileDocument>
>['jsonld'];

/** The unsigned document a draft would publish, for review; null without one. */
export function useProfileDraftDocument(
  values?: ProfileDraftValues | null,
): ProfileDocument | null {
  const [built, setBuilt] = useState<{
    values: ProfileDraftValues;
    document: ProfileDocument | null;
  } | null>(null);
  useEffect(() => {
    if (!values) return;
    let current = true;
    buildProfileDocument(values).then(
      ({ jsonld }) => current && setBuilt({ values, document: jsonld }),
      () => current && setBuilt({ values, document: null }),
    );
    return () => {
      current = false;
    };
  }, [values]);
  return values && built?.values === values ? built.document : null;
}
