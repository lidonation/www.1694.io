import { expect, test, vi } from 'vitest';
import { ProfileHosting } from '@/lib/profileHosting';
import { blake2bHex } from 'blakejs';

const setup = (image?: Blob) => {
  const deps = {
    current: () => true,
    build: vi.fn(async (values) => ({ body: values, authors: [] })),
    image: vi.fn(async () => ({
      contentUrl: 'https://ipfs.example/image',
      sha256: 'imagehash',
      '@type': 'ImageObject' as const,
    })),
    upload: vi.fn(async () => 'https://ipfs.example/metadata'),
    check: vi.fn(
      async () => ({ valid: true }) as { valid: boolean; status?: string },
    ),
  };
  const flow = new ProfileHosting(
    { values: { givenName: 'Ada' }, image, baseHash: null, savedAt: 1 },
    deps,
  );
  return { flow, deps };
};
test('the one prepared string is hashed and uploaded unchanged; retries reuse it', async () => {
  const { flow, deps } = setup();
  await flow.upload();
  const file = flow.snapshot().file!;
  expect(file.hash).toBe(blake2bHex(file.text, undefined, 32));
  expect(deps.upload).toHaveBeenCalledWith(file.text);
  await flow.upload();
  expect(deps.upload).toHaveBeenCalledOnce();
});
test.each([
  {},
  { valid: false },
  { valid: true, status: 'INVALID_HASH' },
  { valid: 'true' },
  { valid: true, status: false },
  { valid: true, status: '' },
  { valid: true, status: null },
])('ambiguous validation fails closed: %j', async (response) => {
  const { flow, deps } = setup();
  await flow.prepare();
  flow.setUrl('https://example.test/file');
  deps.check.mockResolvedValue(response as never);
  await flow.check();
  expect(flow.anchor('self')).toBeNull();
});
test.each([
  ['INVALID_HASH', 'mismatch'],
  ['URL_NOT_FOUND', 'unreachable'],
  ['URL_NOT_ALLOWED', 'not-allowed'],
  ['FILE_TOO_LARGE', 'not-allowed'],
  ['INCORRECT_FORMAT', 'mismatch'],
])('named outcome %s maps to %s', async (status, phase) => {
  const { flow, deps } = setup();
  await flow.prepare();
  flow.setUrl('https://example.test/file');
  deps.check.mockResolvedValue({ valid: false, status });
  await flow.check();
  expect(flow.snapshot().phase).toBe(phase);
  expect(flow.anchor('self')).toBeNull();
});
test('matching URL is enabled only until edited, including an edit during Check', async () => {
  const { flow, deps } = setup();
  await flow.prepare();
  flow.setUrl('https://a.test');
  await flow.check();
  expect(flow.anchor('self')).not.toBeNull();
  flow.setUrl('https://b.test');
  expect(flow.anchor('self')).toBeNull();
  let resolve!: (v: { valid: boolean }) => void;
  deps.check.mockImplementation(() => new Promise((r) => (resolve = r)));
  const checking = flow.check();
  flow.setUrl('https://c.test');
  resolve({ valid: true });
  await checking;
  expect(flow.anchor('self')).toBeNull();
});
test('duplicates are locked and picture success survives a metadata failure', async () => {
  const { flow, deps } = setup(new Blob(['image']));
  deps.upload.mockRejectedValueOnce(new Error('failed'));
  await Promise.all([flow.upload(), flow.upload()]);
  expect(deps.image).toHaveBeenCalledOnce();
  expect(deps.upload).toHaveBeenCalledOnce();
  expect(flow.snapshot().phase).toBe('file-error');
  await flow.upload();
  expect(deps.image).toHaveBeenCalledOnce();
  expect(deps.upload).toHaveBeenCalledTimes(2);
  expect(JSON.parse(flow.snapshot().file!.text).body.image).toMatchObject({
    contentUrl: 'https://ipfs.example/image',
    sha256: 'imagehash',
  });
});
test('image failure prepares no file and retry can succeed', async () => {
  const { flow, deps } = setup(new Blob(['image']));
  deps.image.mockRejectedValueOnce(new Error('failed'));
  await flow.prepare();
  expect(flow.snapshot().phase).toBe('image-error');
  expect(flow.snapshot().file).toBeNull();
  expect(deps.build).not.toHaveBeenCalled();
  await flow.prepare();
  expect(flow.snapshot().file).not.toBeNull();
});
test('401 remains session recovery, not unreachable', async () => {
  const { flow, deps } = setup();
  await flow.prepare();
  flow.setUrl('https://example.test/file');
  deps.check.mockRejectedValue({ response: { status: 401 } });
  await flow.check();
  expect(flow.snapshot()).toMatchObject({
    phase: 'session',
    url: 'https://example.test/file',
  });
  expect(flow.anchor('self')).toBeNull();
});
test('a changed identity or draft discards asynchronous results and denies an old match', async () => {
  const { flow, deps } = setup();
  await flow.upload();
  expect(flow.anchor()).not.toBeNull();
  deps.current = () => false;
  expect(flow.anchor('self')).toBeNull();
});

test('repeated Check starts one request and an account change cannot approve its result', async () => {
  const { flow, deps } = setup();
  await flow.prepare();
  flow.setUrl('https://public.test/m');
  let finish!: (v: { valid: boolean }) => void;
  deps.check.mockImplementation(() => new Promise((r) => (finish = r)));
  const first = flow.check();
  const second = flow.check();
  expect(deps.check).toHaveBeenCalledOnce();
  deps.current = () => false;
  finish({ valid: true });
  await Promise.all([first, second]);
  expect(flow.anchor('self')).toBeNull();
});

test('a file already hosted under the same hash is reused, not uploaded again', async () => {
  const { deps } = setup();
  const remembered = new Map<string, string>();
  const hosted = {
    load: (hash: string) => remembered.get(hash) ?? null,
    save: (hash: string, url: string) => void remembered.set(hash, url),
  };
  const make = (givenName: string) =>
    new ProfileHosting(
      { values: { givenName }, baseHash: null, savedAt: Date.now() },
      { ...deps, hosted },
    );
  await make('Ada').upload();
  expect(deps.upload).toHaveBeenCalledOnce();
  const again = make('Ada');
  await again.prepare();
  expect(again.snapshot().phase).toBe('matched');
  expect(again.anchor()?.url).toBe('https://ipfs.example/metadata');
  await again.upload();
  expect(deps.upload).toHaveBeenCalledOnce();
  const changed = make('Grace');
  await changed.prepare();
  expect(changed.anchor()).toBeNull();
  await changed.upload();
  expect(deps.upload).toHaveBeenCalledTimes(2);
});

test('restoring on return reuses a matching upload and never uploads', async () => {
  const { deps } = setup();
  const hosted = {
    load: () => 'https://ipfs.example/earlier',
    save: vi.fn(),
  };
  const flow = new ProfileHosting(
    { values: { givenName: 'Ada' }, baseHash: null, savedAt: 1 },
    { ...deps, hosted },
  );
  await flow.restore();
  expect(flow.snapshot().phase).toBe('matched');
  expect(flow.anchor()?.url).toBe('https://ipfs.example/earlier');
  expect(deps.upload).not.toHaveBeenCalled();
});

test('a failed restore stays quiet and leaves upload available', async () => {
  const { flow, deps } = setup();
  deps.build.mockRejectedValueOnce(new Error('offline'));
  await flow.restore();
  expect(flow.snapshot()).toMatchObject({ phase: 'idle', busy: false });
  expect(flow.snapshot().file).toBeNull();
  await flow.upload();
  expect(deps.upload).toHaveBeenCalledOnce();
  expect(flow.snapshot().phase).toBe('matched');
});
