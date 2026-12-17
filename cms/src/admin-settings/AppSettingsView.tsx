'use client';

import { Gutter } from '@payloadcms/ui';
import { useEffect, useState, type FormEvent } from 'react';
import { settingsDiff, type SettingsChange, type SettingsState } from '../app-settings-contract';
import inventory from '../app-settings-inventory.json';
import { runtimeSettings, type RuntimeSettingId, type RuntimeSettingValues } from '../runtime-settings.contract';

const endpoint = '/api/app-settings';
const label = (value: boolean | null | undefined) => value == null ? 'Inherit deployment' : value ? 'On' : 'Off';
const owners = [...new Set(inventory.map((entry) => entry.owner))].sort();
const scopeLabel = (environment: SettingsState['environment']) => environment === 'mainnet' ? 'Production / Mainnet' : 'Staging / Preview';

function Diff({ changes }: { changes: SettingsChange[] }) {
  return changes.length ? <ul>{changes.map(({ id, before, after }) => (
    <li key={id}><strong>{id}</strong>: {label(before)} → {label(after)}</li>
  ))}</ul> : <p>No override changes.</p>;
}

function Scope({ environment }: { environment: SettingsState['environment'] }) {
  return <label> Confirm scope <select name="scope" defaultValue="" required>
    <option value="" disabled>Select deployment</option>
    <option value={environment}>{scopeLabel(environment)}</option>
  </select></label>;
}

function Reason() {
  return <label> Reason <input name="reason" required maxLength={2000} /></label>;
}

async function stateRequest(): Promise<SettingsState> {
  const response = await fetch(endpoint, { cache: 'no-store' });
  if (!response.ok) throw new Error(response.status === 403 ? 'Only operators can access App settings.' : 'App settings are unavailable.');
  return response.json();
}

export function AppSettingsView() {
  const [state, setState] = useState<SettingsState>();
  const [draft, setDraft] = useState<{ head: number; values: RuntimeSettingValues }>();
  const [readError, setReadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState('');

  function accept(next: SettingsState, reset = false) {
    setState(next);
    setReadError('');
    setDraft((prior) => reset || !prior ? { head: next.head, values: next.values } : prior);
  }

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const next = await stateRequest();
        if (active) accept(next);
      } catch (problem) {
        if (active) setReadError((problem as Error).message);
      }
    }
    void refresh();
    const timer = setInterval(() => { if (!document.hidden) void refresh(); }, 15_000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>, data: object, message: string, reset = false) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...fields, ...data }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.errors?.[0]?.message ?? 'App settings action failed.');
      setNotice(message);
      form.reset();
      if (result.ticket) setTicket(result.ticket);
      else {
        try { accept(await stateRequest(), reset); }
        catch { setReadError('Saved, but the latest state could not be loaded.'); }
      }
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function update(id: RuntimeSettingId, choice: string) {
    setDraft((prior) => {
      if (!prior) return prior;
      const values = { ...prior.values };
      if (choice === 'inherit') delete values[id];
      else values[id] = choice === 'on';
      return { ...prior, values };
    });
  }

  const observed = state?.propagation;
  const stale = state && draft && state.head !== draft.head;
  const diff = state && draft && !stale ? settingsDiff(state.values, draft.values) : [];
  const writable = !busy && !readError;

  return <Gutter>
    <p><a href="/admin">Back to admin dashboard</a></p>
    <h1>App settings</h1>
    {readError && <p role="alert">{readError}</p>}
    {error && <p role="alert">{error}</p>}
    <p role="status">{notice}</p>
    {!state || !draft ? (!readError && <p>Loading settings…</p>) : <>
      <p><strong>{scopeLabel(state.environment)}</strong> · {state.head ? `Published revision ${state.head}` : 'No published revision'}</p>
      <p aria-live="polite">{observed?.status === 'fresh' && (observed.revision ?? 0) === state.head
        ? `A backend replica confirms revision ${observed.revision ?? 0}. This does not confirm browser caches or unmigrated consumers.`
        : `Warning: Consumer status is stale, pending or unconfirmed (${observed?.status ?? 'not observed'}, backend revision ${observed?.revision ?? 'unknown'}).`}
        {observed?.ageSeconds != null && ` Last confirmed ${observed.ageSeconds}s ago.`}</p>
      {stale && <p role="alert">Your edit is based on revision {draft.head}. Review the new values before starting again.{' '}
        <button type="button" onClick={() => accept(state, true)}>Discard edit and use current revision</button></p>}

      <form onSubmit={(event) => void submit(event, { action: 'edit', basedOn: draft.head, values: draft.values }, 'Proposal saved. Review and publish it below.', true)}>
        <h2>Settings by feature owner</h2>
        {owners.map((owner) => <fieldset key={owner}>
          <legend>{owner}</legend>
          {inventory.filter((entry) => entry.owner === owner).map((entry) => {
            const setting = runtimeSettings.find(({ id }) => id === entry.id);
            const id = setting?.id;
            const last = id && state.history.find((revision) => revision.audit?.diff.some((change) => change.id === id));
            return <section key={entry.id}>
              <h3>{entry.id.replaceAll('-', ' ')}</h3>
              <p>{entry.scope} · {id && setting.networks.some((net) => net === state.environment) ? 'Runtime registered' : entry.status === 'live' ? 'Not available in this scope' : `${entry.status} (read-only)`}</p>
              <p>{setting?.description ?? entry.reason}</p>
              {id && setting.networks.some((net) => net === state.environment) && <>
                <p>Published override: {label(state.values[id])}. Effective on sampled backend: {observed?.effective[id] == null ? 'Not observed' : label(observed.effective[id])}.</p>
                <p>{last ? `Last recorded change: revision ${last.revision}, ${last.publishedBy}, ${last.createdAt}` : 'No change in recent audit history.'}</p>
                <label>Proposed {entry.id.replaceAll('-', ' ')} <select disabled={!!stale || !writable} value={draft.values[id] == null ? 'inherit' : draft.values[id] ? 'on' : 'off'} onChange={(event) => update(id, event.target.value)}>
                  <option value="inherit">Inherit deployment</option>
                  <option value="on">{setting.kind === 'pause' ? 'On only if deployment permits' : 'On'}</option>
                  <option value="off">{setting.kind === 'pause' ? 'Off (pause)' : 'Off'}</option>
                </select></label>
              </>}
            </section>;
          })}
        </fieldset>)}
        <h2>Before and after</h2>
        <Diff changes={diff} />
        <Reason /> <Scope environment={state.environment} />{' '}
        <button disabled={!writable || !!stale || (!diff.length && state.head !== 0)}>Save proposal</button>
      </form>

      <h2>Pending proposals</h2>
      {!state.pending.length && <p>No pending proposals for this revision.</p>}
      {state.pending.map((proposal) => <section key={proposal.id}>
        <h3>{proposal.kind} · Proposal {proposal.id}</h3>
        <p>Based on revision {proposal.basedOn}{proposal.sourceRevision && ` · Source revision ${proposal.sourceRevision}`} · {proposal.proposedBy} · {proposal.createdAt}</p>
        <p>{proposal.reason}</p>
        <Diff changes={proposal.diff} />
        <p>{proposal.highRisk ? 'Pending separate approval: a different operator must publish.' : 'Pending publication.'}</p>
        <form onSubmit={(event) => void submit(event, { action: 'publish', id: proposal.id }, 'Published a new revision. Check consumer status above.', true)}>
          <Scope environment={state.environment} />{' '}
          <button disabled={!writable || (proposal.highRisk && state.actor === proposal.proposedBy)}>{proposal.highRisk ? 'Approve and publish' : 'Publish'} proposal {proposal.id}</button>
        </form>
      </section>)}

      <h2>Publish a restoration</h2>
      <p>This creates a proposal using an earlier revision. Nothing changes until it is published.</p>
      <form onSubmit={(event) => void submit(event, { action: 'restore', basedOn: state.head, revision: Number(new FormData(event.currentTarget).get('revision')) }, 'Restoration proposed. Review its diff and publish it above.') }>
        <label>Earlier revision <input type="number" name="revision" min={1} max={Math.max(1, state.head - 1)} step={1} required /></label>{' '}
        <Reason /> <Scope environment={state.environment} />{' '}
        <button disabled={!writable || state.head < 2}>Propose restoration</button>
      </form>

      <h2>Preview to production promotion</h2>
      {!state.promotionEnabled ? <p>Promotion is not configured.</p> : state.environment === 'preview' ? <>
        <form onSubmit={(event) => void submit(event, { action: 'export', revision: state.head }, 'Signed Preview change exported. It expires in 24 hours.') }>
          <Scope environment={state.environment} />{' '}
          <button disabled={!writable || !state.history[0]?.audit?.diff.length}>Export current published change</button>
        </form>
        {ticket && <label>Signed Preview change <textarea readOnly value={ticket} rows={4} /></label>}
      </> : <form onSubmit={(event) => void submit(event, { action: 'promote', basedOn: state.head }, 'Promotion proposed. A different operator must review and publish.') }>
        <label>Signed Preview change <textarea name="ticket" required maxLength={8192} rows={4} /></label>{' '}
        <Reason /> <Scope environment={state.environment} />{' '}
        <button disabled={!writable}>Propose promotion to production</button>
      </form>}

      <h2>Recent revision history</h2>
      {!state.history.length && <p>No published revisions.</p>}
      {state.history.map((revision) => <details key={revision.id}>
        <summary>Revision {revision.revision} · {revision.audit?.kind ?? 'legacy publish'} · {revision.createdAt}</summary>
        <p>{revision.environment} · Published by {revision.publishedBy ?? 'not recorded'} · {revision.reason}</p>
        {revision.audit && <><p>Proposed by {revision.audit.proposedBy} at {revision.audit.proposedAt}.</p><Diff changes={revision.audit.diff} /></>}
      </details>)}
    </>}
  </Gutter>;
}
