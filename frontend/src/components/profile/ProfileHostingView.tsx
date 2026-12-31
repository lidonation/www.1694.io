'use client';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useTranslations } from 'next-intl';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { RadioGroup } from '@/components/ui/RadioGroup';
import type { ProfileHosting } from '@/lib/profileHosting';
import type { ProfileSigningAnchor } from '@/lib/profileHosting.types';

export function downloadPreparedProfile(
  text: string,
  name = 'profile-metadata.jsonld',
) {
  const url = URL.createObjectURL(
    new Blob([text], { type: 'application/ld+json;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function ProfileHostingView({
  flow,
  newPicture,
  drepId,
  network,
  networkName,
  storageKey,
  onContinue,
  embedded = false,
  notice,
  onAnchorChange,
}: {
  onAnchorChange?: (anchor: ProfileSigningAnchor | null) => void;
  embedded?: boolean;
  notice?: ReactNode;
  flow: ProfileHosting;
  newPicture: boolean;
  drepId: string;
  network: number;
  networkName: string;
  /** Page mode persists the address and owns its footer; embedded mode does neither. */
  storageKey?: string;
  onContinue?: (anchor: ProfileSigningAnchor) => void;
}) {
  const t = useTranslations('profileHosting');
  const [mode, setMode] = useState<'ipfs' | 'self'>('ipfs');
  const state = useSyncExternalStore(
    flow.subscribe,
    flow.snapshot,
    flow.snapshot,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    try {
      const address = storageKey ? sessionStorage.getItem(storageKey) : null;
      if (address) flow.setUrl(address);
    } catch {
      /* Session storage may be disabled; keep the in-memory address. */
    }
  }, [flow, storageKey]);
  const anchor = flow.anchor(mode);
  useEffect(() => {
    const ready = flow.anchor(mode);
    onAnchorChange?.(ready ? { ...ready, drepId, network } : null);
  }, [flow, mode, state, drepId, network, onAnchorChange]);
  const error = ['mismatch', 'unreachable', 'not-allowed'].includes(
    state.phase,
  );
  let status = state.phase;
  if (status === 'matched' && !anchor) status = 'prepared';
  return (
    <section
      aria-label={t('title')}
      className="text-text-primary wide:max-w-[49rem] gap-space-5 p-space-4 md:p-space-6 mx-auto flex w-full max-w-4xl min-w-0 flex-col"
    >
      {!embedded && (
        <h1
          ref={heading}
          tabIndex={-1}
          id="hosting-title"
          className="type-title-xl"
        >
          {t('title')}
        </h1>
      )}
      <p className="type-label">
        {t('fee')} · {networkName}
      </p>
      <p className="type-body wrap-anywhere">
        {t('drep')}: {drepId}
      </p>
      <p className="type-body">{notice ?? t('nothingSent')}</p>
      <RadioGroup
        label={t('choice')}
        name="metadata-hosting"
        value={mode}
        disabled={state.busy}
        options={[
          { value: 'ipfs', label: t('ipfs') },
          { value: 'self', label: t('self') },
        ]}
        onValueChange={(value) => setMode(value === 'self' ? 'self' : 'ipfs')}
      />
      <p className="type-body-small">
        {mode === 'ipfs' ? t('ipfsNotice') : t('selfNotice')}
      </p>
      {newPicture ? (
        <p className="bg-status-info-bg border-border-subtle p-space-4 rounded-medium border">
          {t('pictureNotice')}
        </p>
      ) : null}
      {mode === 'ipfs' ? (
        state.hostedUrl ? null : (
          <div>
            <Button
              pending={state.busy}
              pendingLabel={t('working')}
              data-agent-confirm={t('ipfsNotice')}
              onClick={() => void flow.upload()}
            >
              {state.phase === 'file-error' || state.phase === 'image-error'
                ? t('retry')
                : t('upload')}
            </Button>
          </div>
        )
      ) : (
        <div className="gap-space-4 flex min-w-0 flex-col">
          {!state.file ? (
            <div>
              <Button
                pending={state.busy}
                pendingLabel={t('working')}
                data-agent-confirm={newPicture ? t('pictureNotice') : undefined}
                onClick={() => void flow.prepare()}
              >
                {state.phase === 'image-error' || state.phase === 'file-error'
                  ? t('retry')
                  : t('prepare')}
              </Button>
            </div>
          ) : null}
          <div>
            <Button
              variant="secondary"
              disabled={!state.file || state.busy}
              onClick={() => {
                if (state.file)
                  downloadPreparedProfile(
                    state.file.text,
                    embedded ? 'vote-rationale.jsonld' : undefined,
                  );
              }}
            >
              {t('download')}
            </Button>
          </div>
          <form
            className="gap-space-3 flex min-w-0 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              void flow.check();
            }}
          >
            <Field
              label={t('url')}
              type="url"
              value={state.url}
              onValueChange={(value) => {
                flow.setUrl(value);
                try {
                  if (storageKey) sessionStorage.setItem(storageKey, value);
                } catch {
                  /* Keep editing when storage is unavailable. */
                }
              }}
              description={t('exact')}
              error={error ? t(`states.${state.phase}`) : undefined}
            />
            <div>
              <OnlineButton
                type="submit"
                pending={state.phase === 'checking'}
                pendingLabel={t('checking')}
                disabled={!state.file || !state.url || state.busy}
              >
                {t('check')}
              </OnlineButton>
            </div>
          </form>
        </div>
      )}
      <p role="status" aria-live="polite" className="type-body-small">
        {t(`states.${status}`)}
      </p>
      {state.file ? (
        <dl className="bg-surface-sunken type-body-small gap-space-2 p-space-4 rounded-medium flex min-w-0 flex-col">
          <dt className="font-semibold">{t('destination')}</dt>
          <dd className="wrap-anywhere">
            {mode === 'ipfs'
              ? state.hostedUrl || t('notReady')
              : state.url || t('notReady')}
          </dd>
          <dt className="font-semibold">{t('hash')}</dt>
          <dd className="font-mono wrap-anywhere">{state.file.hash}</dd>
        </dl>
      ) : null}
      <p className="type-body-small text-text-secondary">{t('invalidates')}</p>
      {onContinue && (
        <div className="gap-space-3 flex flex-wrap">
          <Button
            disabled={!anchor}
            onClick={() => {
              const current = flow.anchor(mode);
              if (current) onContinue({ ...current, drepId, network });
            }}
          >
            {t('continue')}
          </Button>
          <Button
            variant="secondary"
            href="/dreps/workflow/profile/update/step4"
          >
            {t('back')}
          </Button>
          <Button variant="text" href="/dreps/workflow/profile/update/step1">
            {t('edit')}
          </Button>
        </div>
      )}
    </section>
  );
}
