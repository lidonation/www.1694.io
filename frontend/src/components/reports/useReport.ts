'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  post,
  readCredentials,
  reportTotalsKey,
  type Receipt,
  type Refusal,
  type ReportCredentials,
} from './reportApi';

type Phase =
  | 'idle'
  | 'sending'
  | 'checking'
  | 'retry-same'
  | 'failed'
  | 'limited'
  | 'invalid'
  | Refusal
  | Receipt;
type Resend = { receiptId: string; resendKey: string };
// Renewed well before the two hours the server allows.
const credentialsLastFor = 90 * 60_000;
const blank = {
  kind: 'bug',
  title: '',
  details: '',
  more: '',
  page: '',
  email: '',
  website: '',
};
const emailSchema = z.email();
export const validEmail = (value: string) =>
  emailSchema.safeParse(value.trim()).success;

export const validPage = (value: string) => !/\s/.test(value.trim());

/**
 * The draft, its receipt and the recovery of an uncertain attempt. Kept outside
 * the drawer, so closing it loses nothing.
 */
export function useReport() {
  const client = useQueryClient();
  const [form, setForm] = useState(blank);
  const [phase, setPhase] = useState<Phase>('idle');
  // Why a locked draft could not be sent again; the phase itself must not change.
  const [retryProblem, setRetryProblem] = useState<Refusal | null>(null);
  const [checks, setChecks] = useState(0);
  const [busy, setBusy] = useState(false);
  const [resend, setResend] = useState<Resend | null>(null);
  const [access, setAccess] = useState<
    'loading' | 'unavailable' | ReportCredentials
  >('loading');
  // A new number asks Turnstile for a new token.
  const [attempt, setAttempt] = useState(0);
  const token = useRef<string>(null);
  const checkFailed = useRef(false);
  const accessUntil = useRef(0);
  const id = useRef<string>(null);
  const confirmedId = useRef<string>(null);
  const resendKey = useRef<string>(null);
  const running = useRef(false);

  const loadAccess = useCallback(async () => {
    setAccess('loading');
    try {
      const next = await readCredentials();
      accessUntil.current = Date.now() + credentialsLastFor;
      setAccess(next);
    } catch {
      accessUntil.current = 0;
      setAccess('unavailable');
    }
  }, []);

  /** Called each time the drawer opens. */
  function open() {
    if (accessUntil.current < Date.now()) void loadAccess();
    if (phase === 'verification-unavailable') retryVerification();
    if (typeof phase === 'object') {
      if (!phase.url) void refreshReceipt();
      return;
    }
    // The path only: a query or fragment can carry private values.
    if (phase === 'idle' && !form.title && !form.details)
      setForm((value) => ({ ...value, page: window.location.pathname }));
  }

  async function refreshReceipt() {
    if (!confirmedId.current) return;
    try {
      const value = await post('/status', { receiptId: confirmedId.current });
      if (value.state === 'confirmed')
        setPhase((current) => (typeof current === 'object' ? value : current));
    } catch {
      // The number already shown stays valid.
    }
  }

  function retryVerification() {
    checkFailed.current = false;
    setRetryProblem(null);
    setPhase((current) =>
      current === 'verification-unavailable' ? 'idle' : current,
    );
    setAttempt((value) => value + 1);
  }

  function update(patch: Partial<typeof form>) {
    if (running.current || phase === 'checking' || phase === 'retry-same')
      return;
    id.current = null;
    resendKey.current = null;
    setForm((value) => ({ ...value, ...patch }));
    setPhase((value) =>
      value === 'verification-unavailable' ? value : 'idle',
    );
  }

  function accept(value: Awaited<ReturnType<typeof post>>, lookup: boolean) {
    switch (value.state) {
      case 'confirmed':
        setPhase(value);
        if (id.current && resendKey.current)
          setResend({ receiptId: id.current, resendKey: resendKey.current });
        setForm(blank);
        confirmedId.current = id.current;
        resendKey.current = null;
        id.current = null;
        void client.invalidateQueries({ queryKey: reportTotalsKey });
        break;
      case 'missing':
        setPhase(lookup ? 'retry-same' : 'checking');
        break;
      case 'retryable':
        setPhase('failed');
        break;
      case 'checking':
        setPhase('checking');
        break;
      case 'refused':
        setPhase(value.code);
        if (value.code === 'form-expired') void loadAccess();
        break;
      default:
        if (!lookup) setPhase(value.state);
    }
  }

  async function submit(followUpEnabled: boolean) {
    if (
      running.current ||
      phase === 'checking' ||
      typeof phase === 'object' ||
      typeof access === 'string'
    )
      return;
    const email = followUpEnabled ? form.email.trim() : '';
    if (
      !form.title.trim() ||
      !form.details.trim() ||
      !validPage(form.page) ||
      (email && !validEmail(email))
    ) {
      setPhase('invalid');
      return;
    }
    const retrying = phase === 'retry-same';
    if (!token.current) {
      if (checkFailed.current) retryVerification();
      else if (retrying) setRetryProblem('verification');
      else setPhase('verification');
      return;
    }
    running.current = true;
    setPhase('sending');
    setRetryProblem(null);
    setChecks(0);
    try {
      id.current ??= crypto.randomUUID();
      if (email) resendKey.current ??= crypto.randomUUID();
      const { kind, title, details, website } = form;
      const more = form.more.trim();
      const page = form.page.trim();
      const value = await post('', {
        receiptId: id.current,
        kind,
        title,
        details,
        ...(more && { more }),
        ...(page && { page }),
        ...(email &&
          resendKey.current && {
            followUp: { email, resendKey: resendKey.current },
          }),
        website,
        formToken: access.token,
        turnstile: token.current,
      });
      if (retrying && value.state === 'limited') setPhase('checking');
      else if (retrying && value.state === 'refused') {
        // The first attempt may still exist, so its draft stays locked.
        setPhase('retry-same');
        setRetryProblem(value.code);
        if (value.code === 'form-expired') void loadAccess();
      } else accept(value, false);
    } catch {
      setPhase('checking');
    } finally {
      running.current = false;
      token.current = null;
      setAttempt((value) => value + 1);
    }
  }

  async function check() {
    if (running.current || !id.current) return;
    running.current = true;
    setBusy(true);
    try {
      accept(await post('/status', { receiptId: id.current }), true);
    } catch {
      // A lookup error does not prove that the original write failed.
    } finally {
      running.current = false;
      setBusy(false);
      setChecks((value) => value + 1);
    }
  }

  const checker = useRef(check);
  useEffect(() => {
    checker.current = check;
  });
  useEffect(() => {
    if (phase !== 'checking' || checks >= 4) return;
    const timer = setTimeout(
      () => void checker.current(),
      checks === 0 ? 1500 : 8000,
    );
    return () => clearTimeout(timer);
  }, [phase, checks]);

  return {
    form,
    phase,
    retryProblem: phase === 'retry-same' ? retryProblem : null,
    busy,
    checks,
    resend,
    access,
    attempt,
    open,
    update,
    submit,
    check,
    loadAccess,
    setToken: (value: string | null) => {
      token.current = value;
      if (value) checkFailed.current = false;
    },
    verificationFailed: () => {
      checkFailed.current = true;
      setRetryProblem('verification-unavailable');
      setPhase((current) =>
        current === 'idle' || current === 'verification'
          ? 'verification-unavailable'
          : current,
      );
    },
    reset: () => {
      setResend(null);
      setPhase('idle');
      setForm({ ...blank, page: window.location.pathname });
    },
  };
}
export type Report = ReturnType<typeof useReport>;
