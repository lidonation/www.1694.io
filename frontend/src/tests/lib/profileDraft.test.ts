import 'fake-indexeddb/auto';
import { Blob as NodeBlob } from 'node:buffer';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { openDB } from 'idb';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { setDraftOwner } from '@/lib/accountDrafts';
import { getItemFromIndexedDB, setItemToIndexedDB } from '@/lib/indexedDb';
import {
  PROFILE_DRAFT_SCHEMA_VERSION,
  clearLegacyProfileDrafts,
  loadProfileDraft,
  markProfileDraftUnsaved,
  markProfileDraftUnchanged,
  profileDraftFile,
  profileDraftSnapshot,
  retireProfileDraft,
  saveProfileDraft,
  type ProfileDraftScope,
} from '@/lib/profileDraft';

const MAINNET = 1;
const PREVIEW = 0;
const scope = (
  stakeAddress: string,
  drepId: string,
  network = MAINNET,
): ProfileDraftScope => ({ stakeAddress, drepId, network });
const values = { givenName: 'Ada', references: [{ label: 'X', uri: 'x.io' }] };

let drepSeed = 0;
const freshDrep = () => `drep1test${++drepSeed}`;

beforeEach(() => {
  localStorage.clear();
  setDraftOwner('stakeA', MAINNET);
});
afterEach(() => vi.restoreAllMocks());

test('a draft is restored only for the same account, DRep and network', async () => {
  const drep = freshDrep();
  await saveProfileDraft(scope('stakeA', drep), { values, baseHash: 'base' });

  expect((await loadProfileDraft(scope('stakeA', drep)))?.values).toEqual(
    values,
  );
  expect(await loadProfileDraft(scope('stakeA', freshDrep()))).toBeNull();

  setDraftOwner('stakeB', MAINNET);
  expect(await loadProfileDraft(scope('stakeB', drep))).toBeNull();
  expect(await loadProfileDraft(scope('stakeA', drep))).toBeNull();
  expect(profileDraftSnapshot(scope('stakeA', drep)).draft).toBeNull();

  setDraftOwner('stakeA', PREVIEW);
  expect(await loadProfileDraft(scope('stakeA', drep, PREVIEW))).toBeNull();
});

test('a draft written under another schema version is not restored', async () => {
  const drep = freshDrep();
  await saveProfileDraft(scope('stakeA', drep), { values, baseHash: null });
  const db = await openDB('profile-drafts');
  const current = [PROFILE_DRAFT_SCHEMA_VERSION, MAINNET, 'stakeA', drep];
  const stored = await db.get('drafts', current);
  await db.delete('drafts', current);
  await db.put('drafts', stored, [
    PROFILE_DRAFT_SCHEMA_VERSION + 1,
    MAINNET,
    'stakeA',
    drep,
  ]);
  db.close();

  expect(await loadProfileDraft(scope('stakeA', drep))).toBeNull();
});

test('the chosen image round-trips byte for byte', async () => {
  const drep = freshDrep();
  const bytes = Uint8Array.from({ length: 2048 }, (_, i) => (i * 31) % 256);
  await saveProfileDraft(scope('stakeA', drep), {
    values,
    // jsdom's Blob cannot be structured-cloned; browsers and Node can.
    image: new NodeBlob([bytes], { type: 'image/png' }) as unknown as Blob,
    baseHash: null,
  });

  const restored = (await loadProfileDraft(scope('stakeA', drep)))!.image!;
  expect(restored.type).toBe('image/png');
  expect(new Uint8Array(await restored.arrayBuffer())).toEqual(bytes);
});

test('a draft holds form values, the image, the base hash and a time, and no signing material', async () => {
  const drep = freshDrep();
  const signed = {
    ...values,
    authors: [{ witness: { signature: 'sig', publicKey: 'key' } }],
    signatures: { signature: 'sig', key: 'key' },
  };
  await saveProfileDraft(scope('stakeA', drep), {
    values: signed,
    baseHash: 'base',
  });

  const stored = (await loadProfileDraft(scope('stakeA', drep)))!;
  expect(Object.keys(stored).sort()).toEqual([
    'baseHash',
    'revision',
    'savedAt',
    'values',
  ]);
  expect(stored.values).toEqual(values);
  expect(stored.baseHash).toBe('base');
  expect(profileDraftFile(signed).text).not.toMatch(/sig|witness|authors/);
  expect(JSON.parse(profileDraftFile(signed).text)).toEqual(values);
});

test('a rejected write reports failed, never saved, and keeps the last saved draft', async () => {
  const drep = freshDrep();
  await saveProfileDraft(scope('stakeA', drep), { values, baseHash: null });
  const savedAt = profileDraftSnapshot(scope('stakeA', drep)).savedAt;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
    throw new DOMException('Storage is full', 'QuotaExceededError');
  });

  const result = await saveProfileDraft(scope('stakeA', drep), {
    values: { givenName: 'Changed' },
    baseHash: null,
  });

  expect(result).toBeNull();
  expect(profileDraftSnapshot(scope('stakeA', drep))).toMatchObject({
    state: 'failed',
    savedAt,
  });
  vi.restoreAllMocks();
  expect((await loadProfileDraft(scope('stakeA', drep)))?.values).toEqual(
    values,
  );
});

test('writes stop when the account changes, and the old draft waits for its account', async () => {
  const drep = freshDrep();
  const mine = scope('stakeA', drep);
  await saveProfileDraft(mine, { values, baseHash: null });

  setDraftOwner('stakeB', MAINNET);
  expect(
    await saveProfileDraft(mine, {
      values: { givenName: 'Late write' },
      baseHash: null,
    }),
  ).toBeNull();
  setDraftOwner(null, MAINNET);
  expect(await loadProfileDraft(mine)).toBeNull();

  setDraftOwner('stakeA', MAINNET);
  expect((await loadProfileDraft(mine))?.values).toEqual(values);
});

test('retiring one draft after publishing leaves the others in place', async () => {
  const published = scope('stakeA', freshDrep());
  const other = scope('stakeA', freshDrep());
  await saveProfileDraft(published, { values, baseHash: null });
  await saveProfileDraft(other, { values, baseHash: null });

  await retireProfileDraft(published);

  expect(await loadProfileDraft(published)).toBeNull();
  expect(profileDraftSnapshot(published).state).toBe('none');
  expect((await loadProfileDraft(other))?.values).toEqual(values);
});

test('the store reports saved, then unsaved after an edit, with the last saved time', async () => {
  const mine = scope('stakeA', freshDrep());
  expect(profileDraftSnapshot(mine).state).toBe('none');

  const draft = await saveProfileDraft(mine, { values, baseHash: null });
  expect(profileDraftSnapshot(mine)).toMatchObject({
    state: 'saved',
    savedAt: draft!.savedAt,
  });

  markProfileDraftUnsaved(mine);
  expect(profileDraftSnapshot(mine)).toMatchObject({
    state: 'unsaved',
    savedAt: draft!.savedAt,
  });
});

test('drafts from before 2.0 are removed once, and nothing else is touched', async () => {
  const mine = scope('stakeA', freshDrep());
  await saveProfileDraft(mine, { values, baseHash: null });
  const scoped = 'account-draft:1:stakeA:';
  const legacyRows = ['metadataJsonLd', 'metadataJsonHash'].flatMap((key) => [
    key,
    scoped + key,
  ]);
  for (const key of legacyRows) await setItemToIndexedDB(key, { old: true });
  await setItemToIndexedDB('login_file_data', 'kept');
  for (const key of ['isUpdating', 'signatures'])
    for (const name of [key, scoped + key]) localStorage.setItem(name, '"old"');
  localStorage.setItem(
    `${scoped}profile-context`,
    JSON.stringify({ drepMetadata: { jsonLd: {} }, dRepClaimProgress: {} }),
  );
  localStorage.setItem('theme', 'dark');

  await clearLegacyProfileDrafts();

  for (const key of legacyRows)
    expect(await getItemFromIndexedDB(key)).toBeUndefined();
  expect(await getItemFromIndexedDB('login_file_data')).toBe('kept');
  expect(Object.keys(localStorage).sort()).toEqual([
    `${scoped}profile-context`,
    'profile-draft:legacy-cleared',
    'theme',
  ]);
  expect(localStorage.getItem(`${scoped}profile-context`)).toBe(
    JSON.stringify({ dRepClaimProgress: {} }),
  );
  expect((await loadProfileDraft(mine))?.values).toEqual(values);

  const scan = vi.spyOn(IDBObjectStore.prototype, 'getAllKeys');
  await clearLegacyProfileDrafts();
  expect(scan).not.toHaveBeenCalled();
  expect((await loadProfileDraft(mine))?.values).toEqual(values);
});

test('no code outside the store reads or writes the old draft entries', () => {
  const storageCall =
    /\(\s*['"`](metadataJsonLd|metadataJsonHash|isUpdating|signatures)['"`]/;
  const offenders = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter(
      (file) =>
        /\.(ts|tsx|js|jsx)$/.test(file) &&
        !file.startsWith('tests') &&
        file !== join('lib', 'profileDraft.ts'),
    )
    .filter((file) =>
      storageCall.test(readFileSync(join('src', file), 'utf8')),
    );
  expect(offenders).toEqual([]);
});

test('an unreadable profile context does not stop the clean-up of the old entries', async () => {
  const scoped = `account-draft:${MAINNET}:stakeA:`;
  localStorage.setItem(`${scoped}profile-context`, '{not json');
  localStorage.setItem(`${scoped}isUpdating`, 'true');
  localStorage.setItem('signatures', '{}');

  await clearLegacyProfileDrafts();

  expect(localStorage.getItem(`${scoped}isUpdating`)).toBeNull();
  expect(localStorage.getItem('signatures')).toBeNull();
  expect(localStorage.getItem('profile-draft:legacy-cleared')).toBe('1');
});

test('publication retires only the reviewed revision, never a newer saved or unsaved draft', async () => {
  const mine = scope('stakeA', freshDrep());
  const first = await saveProfileDraft(mine, { values, baseHash: null });
  expect(await retireProfileDraft(mine, first!.savedAt + 1)).toBe(false);
  markProfileDraftUnsaved(mine);
  expect(await retireProfileDraft(mine, first!.savedAt, first!.revision)).toBe(
    false,
  );
  markProfileDraftUnchanged(mine);
  expect(await retireProfileDraft(mine, first!.savedAt, first!.revision)).toBe(
    true,
  );
  expect(await loadProfileDraft(mine)).toBeNull();
});

test('publication cannot retire a different revision saved in the same millisecond', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(123456);
  const mine = scope('stakeA', freshDrep());
  const first = await saveProfileDraft(mine, { values, baseHash: null });
  const newer = await saveProfileDraft(mine, {
    values: { givenName: 'Newer' },
    baseHash: null,
  });
  expect(await retireProfileDraft(mine, first!.savedAt, first!.revision)).toBe(
    false,
  );
  expect((await loadProfileDraft(mine))?.values).toEqual(newer!.values);
});

test('database deletion releases the cached connection and a later draft reopens it', async () => {
  const mine = scope('stakeA', freshDrep());
  await saveProfileDraft(mine, { values, baseHash: null });
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase('profile-drafts');
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () =>
      reject(new Error('The draft connection blocks database cleanup'));
  });
  expect(await loadProfileDraft(mine)).toBeNull();
  await saveProfileDraft(mine, { values, baseHash: 'reopened' });
  expect((await loadProfileDraft(mine))?.baseHash).toBe('reopened');
});
