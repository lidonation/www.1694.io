import { blake2bHex } from 'blakejs';
import type { ProfileDraft } from './profileDraft';
import type { HostingPhase, PreparedProfileFile } from './profileHosting.types';

type Picture = { '@type': 'ImageObject'; contentUrl: string; sha256: string };
type Dependencies = {
  current: () => boolean;
  preflight?: () => Promise<void>;
  build: (
    values: Record<string, unknown>,
    source?: Record<string, unknown>,
  ) => Promise<unknown>;
  image: (blob: Blob) => Promise<Picture>;
  upload: (text: string) => Promise<string>;
  check: (hash: string, url: string) => Promise<unknown>;
  /**
   * Remembers hosted files by content hash so a file identical to one already
   * uploaded is reused instead of uploaded again, across visits and re-saves.
   */
  hosted?: {
    load: (hash: string) => string | null;
    save: (hash: string, url: string) => void;
  };
};
type Snapshot = {
  phase: HostingPhase;
  file: PreparedProfileFile | null;
  url: string;
  hostedUrl: string | null;
  busy: boolean;
};

export class ProfileHosting {
  private state: Snapshot = {
    phase: 'idle',
    file: null,
    url: '',
    hostedUrl: null,
    busy: false,
  };
  private listeners = new Set<() => void>();
  private picture: Picture | null = null;
  private checked: { url: string; file: PreparedProfileFile } | null = null;
  private revision = 0;

  constructor(
    private draft: ProfileDraft,
    private deps: Dependencies,
  ) {}

  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  /** Re-renders subscribers when the session's validity changes outside the flow. */
  refresh = () => this.update({});
  private update(next: Partial<Snapshot>) {
    this.state = { ...this.state, ...next };
    this.listeners.forEach((notify) => notify());
  }
  setUrl(url: string) {
    ++this.revision;
    this.checked = null;
    let phase: HostingPhase = this.state.file ? 'prepared' : 'idle';
    if (this.state.busy) phase = this.state.phase;
    this.update({ url, phase });
  }

  anchor(mode: 'ipfs' | 'self' = 'ipfs') {
    if (!this.deps.current() || this.state.busy || !this.state.file)
      return null;
    let url = this.state.hostedUrl;
    if (mode === 'self') {
      url = null;
      if (
        this.checked?.url === this.state.url &&
        this.checked.file === this.state.file
      )
        url = this.state.url;
    }
    return url ? { ...this.state.file, url } : null;
  }
  private async prepareFile() {
    if (this.state.file) return this.state.file;
    await this.deps.preflight?.();
    if (!this.deps.current()) return null;
    let values = this.draft.values;
    if (this.draft.image) {
      this.update({ phase: 'uploading-image' });
      this.picture ??= await this.deps.image(this.draft.image);
      if (!this.deps.current()) return null;
      values = { ...values, image: this.picture };
    }
    this.update({ phase: 'preparing' });
    const document = await this.deps.build(values, this.draft.sourceDocument);
    if (!this.deps.current()) return null;
    const text = JSON.stringify(document);
    const file = Object.freeze({ text, hash: blake2bHex(text, undefined, 32) });
    const hostedUrl = this.deps.hosted?.load(file.hash) ?? null;
    this.update({ file, hostedUrl, phase: hostedUrl ? 'matched' : 'prepared' });
    return file;
  }
  async prepare() {
    if (this.state.busy || !this.deps.current()) return;
    this.update({ busy: true });
    try {
      await this.prepareFile();
    } catch (error) {
      this.failure(error);
    } finally {
      this.update({ busy: false });
    }
  }
  /**
   * Rebuilds the file on return, without uploading, so an earlier upload of
   * the same bytes is found. Nothing was asked for yet, so a failure leaves
   * the flow idle instead of showing an error.
   */
  async restore() {
    if (this.state.busy || this.state.file || !this.deps.current()) return;
    this.update({ busy: true });
    try {
      await this.prepareFile();
    } catch {
      this.update({ phase: 'idle' });
    } finally {
      this.update({ busy: false });
    }
  }
  async upload() {
    if (this.state.busy || !this.deps.current()) return;
    this.update({ busy: true });
    try {
      const file = await this.prepareFile();
      if (!file || !this.deps.current()) return;
      if (!this.state.hostedUrl) {
        this.update({ phase: 'uploading-file' });
        const hostedUrl = await this.deps.upload(file.text);
        if (!this.deps.current()) return;
        this.deps.hosted?.save(file.hash, hostedUrl);
        this.update({ hostedUrl });
      }
      this.update({ phase: 'matched' });
    } catch (error) {
      this.failure(error);
    } finally {
      this.update({ busy: false });
    }
  }
  async check() {
    if (
      this.state.busy ||
      !this.state.file ||
      !this.state.url ||
      !this.deps.current()
    )
      return;
    const { file, url } = this.state;
    const revision = this.revision;
    this.checked = null;
    this.update({ busy: true, phase: 'checking' });
    try {
      const response = (await this.deps.check(file.hash, url)) as {
        valid?: unknown;
        status?: unknown;
      } | null;
      if (!this.deps.current() || revision !== this.revision) return;
      if (response?.valid === true && response.status === undefined) {
        this.checked = { file, url };
        this.update({ phase: 'matched' });
      } else {
        let phase: HostingPhase = 'mismatch';
        if (response?.status === 'URL_NOT_FOUND') phase = 'unreachable';
        if (
          response?.status === 'URL_NOT_ALLOWED' ||
          response?.status === 'FILE_TOO_LARGE'
        )
          phase = 'not-allowed';
        this.update({ phase });
      }
    } catch (error) {
      if (revision === this.revision) this.failure(error, 'unreachable');
    } finally {
      this.update({
        busy: false,
        ...(revision !== this.revision ? { phase: 'prepared' as const } : {}),
      });
    }
  }
  private failure(error: unknown, fallback?: HostingPhase) {
    const status = (error as { response?: { status?: number } })?.response
      ?.status;
    let phase: HostingPhase = fallback ?? 'file-error';
    if (!fallback && this.state.phase === 'uploading-image')
      phase = 'image-error';
    if (status === 401) phase = 'session';
    this.update({ phase });
  }
}
