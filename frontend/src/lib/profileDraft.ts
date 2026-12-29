import { openDB, type IDBPDatabase } from 'idb';
import { draftOwner } from './accountDrafts';

/**
 * The only module that reads or writes a profile draft. A draft belongs to one
 * account, one DRep and one network, lives on this device, and holds plain form
 * values: never a signature, a token or anything already uploaded.
 */
export const PROFILE_DRAFT_SCHEMA_VERSION = 1;

export type ProfileDraftScope = {
  stakeAddress: string;
  drepId: string;
  network: number;
  noteDraftId?: string;
  /** A response or comment, which belongs to an account but to no DRep. */
  textDraftId?: string;
};

export type ProfileDraftValues = Record<string, unknown>;

export type ProfileDraft = {
  values: ProfileDraftValues;
  sourceDocument?: Record<string, unknown>;
  image?: Blob;
  /** Hash of the published metadata this draft was started from. */
  baseHash: string | null;
  savedAt: number;
  revision?: string;
};

export type ProfileDraftState = 'none' | 'saved' | 'unsaved' | 'failed';

export const PROFILE_DRAFT_SAVE_FAILED =
  'Saving failed. Your changes are still on this page.';

export type ProfileDraftSnapshot = {
  state: ProfileDraftState;
  savedAt: number | null;
  draft: ProfileDraft | null;
  loaded: boolean;
};

const DATABASE = 'profile-drafts';
const STORE = 'drafts';
const SIGNING_FIELDS = ['authors', 'witness', 'signature', 'signatures'];
const LEGACY_KEYS = [
  'metadataJsonLd',
  'metadataJsonHash',
  'isUpdating',
  'signatures',
];
const LEGACY_SCOPE = /^account-draft:[^:]*:[^:]*:/;
const LEGACY_CLEARED_KEY = 'profile-draft:legacy-cleared';
const EMPTY: ProfileDraftSnapshot = Object.freeze({
  state: 'none',
  savedAt: null,
  draft: null,
  loaded: false,
});

let connection: Promise<IDBPDatabase> | undefined;
const snapshots = new Map<string, ProfileDraftSnapshot>();
const listeners = new Set<() => void>();

function database() {
  connection ??= openDB(DATABASE, 1, {
    upgrade(db) {
      db.createObjectStore(STORE);
    },
    blocking(_currentVersion, _blockedVersion, event) {
      // Let another tab upgrade or clear storage instead of holding it open.
      (event.target as IDBDatabase).close();
      connection = undefined;
    },
    terminated() {
      connection = undefined;
    },
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

const keyOf = ({
  network,
  stakeAddress,
  drepId,
  noteDraftId,
  textDraftId,
}: ProfileDraftScope) => [
  PROFILE_DRAFT_SCHEMA_VERSION,
  network,
  stakeAddress,
  drepId,
  ...(noteDraftId ? ['note', noteDraftId] : []),
  ...(textDraftId ? ['text', textDraftId] : []),
];

const isSignedInScope = (scope: ProfileDraftScope) => {
  const owner = draftOwner();
  return (
    !!owner &&
    owner.stakeAddress === scope.stakeAddress &&
    owner.network === scope.network
  );
};

function update(scope: ProfileDraftScope, next: Partial<ProfileDraftSnapshot>) {
  const id = JSON.stringify(keyOf(scope));
  snapshots.set(id, { ...(snapshots.get(id) ?? EMPTY), ...next });
  listeners.forEach((notify) => notify());
}

/** Plain, serialisable form values with any signing material removed. */
export function profileDraftValues(
  values: ProfileDraftValues,
): ProfileDraftValues {
  const clean = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(clean);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SIGNING_FIELDS.includes(key))
        .map(([key, child]) => [
          key,
          key === '@context' ? child : clean(child),
        ]),
    );
  };
  return JSON.parse(JSON.stringify(clean(values)));
}

export function subscribeProfileDrafts(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function profileDraftSnapshot(
  scope: ProfileDraftScope | null,
): ProfileDraftSnapshot {
  if (!scope || !isSignedInScope(scope)) return EMPTY;
  return snapshots.get(JSON.stringify(keyOf(scope))) ?? EMPTY;
}

export async function loadProfileDraft(
  scope: ProfileDraftScope,
): Promise<ProfileDraft | null> {
  if (!isSignedInScope(scope)) return null;
  let draft: ProfileDraft | null = null;
  try {
    draft = (await (await database()).get(STORE, keyOf(scope))) ?? null;
  } catch {
    /* Unreadable storage means there is no draft to restore. */
  }
  if (!isSignedInScope(scope)) return null;
  const { state } = profileDraftSnapshot(scope);
  update(scope, {
    draft,
    loaded: true,
    ...(state === 'none' && draft
      ? { state: 'saved', savedAt: draft.savedAt }
      : {}),
  });
  return draft;
}

/** Resolves with the stored draft, or null when nothing was written. */
export async function saveProfileDraft(
  scope: ProfileDraftScope,
  input: {
    values: ProfileDraftValues;
    sourceDocument?: Record<string, unknown>;
    image?: Blob | null;
    baseHash: string | null;
  },
): Promise<ProfileDraft | null> {
  try {
    if (!isSignedInScope(scope))
      throw new Error('The draft belongs to another account or network');
    const draft: ProfileDraft = {
      values: profileDraftValues(input.values),
      ...(input.sourceDocument
        ? { sourceDocument: profileDraftValues(input.sourceDocument) }
        : {}),
      baseHash: input.baseHash,
      savedAt: Date.now(),
      revision: crypto.randomUUID(),
      ...(input.image ? { image: input.image } : {}),
    };
    await (await database()).put(STORE, draft, keyOf(scope));
    update(scope, {
      state: 'saved',
      savedAt: draft.savedAt,
      draft,
      loaded: true,
    });
    return draft;
  } catch {
    update(scope, { state: 'failed' });
    return null;
  }
}

export function markProfileDraftUnsaved(scope: ProfileDraftScope) {
  if (profileDraftSnapshot(scope).state !== 'unsaved')
    update(scope, { state: 'unsaved' });
}

/** The form matches what is stored (or published): nothing is unsaved. */
export function markProfileDraftUnchanged(scope: ProfileDraftScope) {
  const { state, draft } = profileDraftSnapshot(scope);
  if (state === 'unsaved' || state === 'failed')
    update(scope, { state: draft ? 'saved' : 'none' });
}

/** Removes this one draft. It never undoes an upload or a transaction. */
export async function retireProfileDraft(
  scope: ProfileDraftScope,
  expectedSavedAt?: number,
  expectedRevision?: string,
) {
  try {
    if (expectedSavedAt === undefined) {
      await (await database()).delete(STORE, keyOf(scope));
    } else {
      if (!isSignedInScope(scope)) return false;
      const tx = (await database()).transaction(STORE, 'readwrite');
      const stored = await tx.store.get(keyOf(scope));
      const snapshot = profileDraftSnapshot(scope);
      if (!stored && !snapshot.draft) {
        await tx.done;
        return true;
      }
      if (
        stored?.savedAt !== expectedSavedAt ||
        stored?.revision !== expectedRevision ||
        (snapshot.state !== 'none' && snapshot.state !== 'saved') ||
        (snapshot.draft && snapshot.draft.savedAt !== expectedSavedAt)
      ) {
        await tx.done;
        return false;
      }
      await tx.store.delete(keyOf(scope));
      await tx.done;
      if (profileDraftSnapshot(scope).draft !== snapshot.draft) return true;
    }
  } catch {
    return false;
  }
  update(scope, { state: 'none', savedAt: null, draft: null, loaded: true });
  return true;
}

/** Removes matching response and comment drafts of any account, never others. */
export async function removeTextDrafts(
  matches: (draft: ProfileDraft) => boolean,
) {
  try {
    const tx = (await database()).transaction(STORE, 'readwrite');
    for await (const cursor of tx.store) {
      const isText = Array.isArray(cursor.key) && cursor.key[4] === 'text';
      if (isText && matches(cursor.value)) await cursor.delete();
    }
    await tx.done;
  } catch {
    /* Unavailable storage: the next load tries again. */
  }
}

export function profileDraftFile(values: ProfileDraftValues) {
  return {
    name: 'profile-draft.json',
    text: JSON.stringify(profileDraftValues(values), null, 2),
  };
}

export function downloadProfileDraft(values: ProfileDraftValues) {
  const { name, text } = profileDraftFile(values);
  const url = URL.createObjectURL(
    new Blob([text], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Revoked after the click is handled: some browsers cancel the download otherwise.
  setTimeout(() => URL.revokeObjectURL(url));
}

const isLegacyKey = (key: IDBValidKey) =>
  typeof key === 'string' &&
  LEGACY_KEYS.includes(key.replace(LEGACY_SCOPE, ''));

function dropLegacyContextMetadata(key: string) {
  try {
    const { drepMetadata, ...context } = JSON.parse(
      localStorage.getItem(key) ?? '{}',
    );
    if (drepMetadata !== undefined)
      localStorage.setItem(key, JSON.stringify(context));
  } catch {
    /* An unreadable context holds no draft; it must not stop the clean-up. */
  }
}

/**
 * Drafts from before 2.0 carry no account, DRep or network, so they are
 * discarded, once, rather than migrated (spec 06, section 16.2).
 */
export async function clearLegacyProfileDrafts() {
  try {
    if (localStorage.getItem(LEGACY_CLEARED_KEY)) return;
    for (const key of Object.keys(localStorage)) {
      if (isLegacyKey(key)) localStorage.removeItem(key);
      else if (LEGACY_SCOPE.test(key) && key.endsWith(':profile-context'))
        dropLegacyContextMetadata(key);
    }
    const { deleteKeysFromIndexedDB } = await import('./indexedDb');
    await deleteKeysFromIndexedDB(isLegacyKey);
    localStorage.setItem(LEGACY_CLEARED_KEY, '1');
  } catch {
    /* Unavailable storage: the next load tries again. */
  }
}
