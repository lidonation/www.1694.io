'use client';
import {
  useCallback,
  useSyncExternalStore,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type FormEvent,
} from 'react';
import { useAccountDraftKey } from './useAccountDraftKey';
import { useUnsavedChanges } from './useUnsavedChanges';

export function isProfileStep(destination: URL, current: URL) {
  const localePrefix = `/${current.pathname.split('/')[1]}`;
  const path = destination.pathname.startsWith(`${localePrefix}/`)
    ? destination.pathname.slice(localePrefix.length)
    : destination.pathname;
  return (
    destination.origin === current.origin &&
    /^\/dreps\/workflow\/profile\/(?:new|update)(?:\/|$)/.test(path) &&
    (!destination.searchParams.has('drep') ||
      destination.searchParams.get('drep') === current.searchParams.get('drep'))
  );
}

function snapshot(form: HTMLFormElement) {
  return JSON.stringify(
    [
      ...form.querySelectorAll<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >('input, textarea, select'),
    ].map((field) => {
      if (field instanceof HTMLInputElement) {
        if (field.type === 'file')
          return [...(field.files ?? [])].map((file) => [
            file.name,
            file.size,
            file.lastModified,
          ]);
        if (field.type === 'checkbox' || field.type === 'radio')
          return [field.value, field.checked];
      }
      if (field instanceof HTMLSelectElement && field.multiple)
        return [...field.selectedOptions].map((option) => option.value);
      return field.value;
    }),
  );
}

function subscribeToStorage(notify: () => void) {
  window.addEventListener('storage', notify);
  return () => window.removeEventListener('storage', notify);
}

export function useProfileUnsavedChanges(active: boolean, drepId?: string) {
  const draftKey = useAccountDraftKey();
  const currentPage = useRef<URL | null>(null);
  useLayoutEffect(() => {
    currentPage.current = new URL(location.href);
  });
  const baselines = useRef(new Map<HTMLFormElement, string>());
  const dirtyForms = useRef(new Set<HTMLFormElement>());
  const [dirty, setDirty] = useState(false);
  const restored = useSyncExternalStore(
    subscribeToStorage,
    useCallback(() => {
      try {
        return [
          'isUpdating',
          `form:new-profile:${drepId ?? ''}`,
          `form:update-profile:${drepId ?? ''}`,
        ].some((key) => {
          const scoped = draftKey(key);
          const value =
            scoped &&
            (sessionStorage.getItem(scoped) ?? localStorage.getItem(scoped));
          return !!value && value !== 'false';
        });
      } catch {
        return false;
      }
    }, [draftKey, drepId]),
    () => false,
  );
  useUnsavedChanges({
    dirty: active && (dirty || restored),
    work: 'profile',
    allowNavigation: (destination) =>
      !!currentPage.current && isProfileStep(destination, currentPage.current),
  });
  const remember = (form: HTMLFormElement | null) => {
    if (form && !baselines.current.has(form))
      baselines.current.set(form, snapshot(form));
  };
  const check = (form: HTMLFormElement | null) => {
    if (!form) return;
    const baseline = baselines.current.get(form);
    if (baseline === undefined || snapshot(form) !== baseline)
      dirtyForms.current.add(form);
    else dirtyForms.current.delete(form);
    setDirty(dirtyForms.current.size > 0);
  };
  return {
    onFocusCapture(event: FocusEvent<HTMLElement>) {
      remember(event.target.closest('form'));
    },
    onClickCapture(event: FormEvent<HTMLElement>) {
      if (!(event.target instanceof HTMLElement)) return;
      const form = event.target.closest('form');
      remember(form);
      // Add/remove and upload controls can change unnamed, controlled fields
      // without a native change event. Read them after React commits the action.
      requestAnimationFrame(() => check(form));
    },
    onChangeCapture(event: FormEvent<HTMLElement>) {
      if (event.target instanceof HTMLElement)
        check(event.target.closest('form'));
    },
  };
}
