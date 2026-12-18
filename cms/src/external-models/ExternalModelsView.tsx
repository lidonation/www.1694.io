'use client';

import { Gutter } from '@payloadcms/ui';
import { useEffect, useState, type FormEvent } from 'react';

type Kind = 'chain' | 'offchain';
interface Catalog { chain: { network: string; views: string[] } | null; offchain: { views: string[] } | null }
interface Answer {
  data: unknown;
  next_cursor?: string | null;
  freshness?: string; history?: string; epoch?: number | null; updated_at?: string | null; network?: string;
  limit?: number; offset?: number;
}

// Parameters each view understands; the server validates every value again.
const fields: Record<Kind, Record<string, string[]>> = {
  chain: {
    tip: [], proposals: ['type', 'status', 'order', 'limit'], 'proposal-metadata': ['tx', 'index'],
    'proposal-tally': ['tx', 'index'], votes: ['proposal', 'voter_role', 'voter', 'limit'], dreps: ['epoch', 'limit'],
    'drep-distribution': ['epoch'], 'stake-history': ['stake', 'limit'], 'stake-delegations': ['stake', 'limit'],
    committee: ['epoch'], treasury: ['from', 'to'], 'treasury-withdrawals': ['limit'],
  },
  offchain: {
    sources: ['group', 'cycle', 'sort', 'limit'], proposals: ['group', 'cycle', 'proposal', 'sort', 'limit'],
    results: ['group', 'cycle', 'proposal', 'state', 'sort', 'limit'], recertifications: ['group', 'cycle', 'sort', 'limit'],
    votes: ['group', 'cycle', 'proposal', 'drep', 'sort', 'limit'],
  },
};

const cell = (value: unknown) => value === null || value === undefined ? '—'
  : typeof value === 'object' ? <code>{JSON.stringify(value)}</code> : String(value);

function Rows({ data }: { data: unknown }) {
  if (!Array.isArray(data)) return <pre style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(data, null, 2)}</pre>;
  if (!data.length) return <p>No records.</p>;
  const columns = [...new Set(data.flatMap((row) => row && typeof row === 'object' ? Object.keys(row) : []))];
  return <div style={{ overflowX: 'auto' }}><table>
    <thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
    <tbody>{data.map((row, i) => <tr key={i}>{columns.map((column) => <td key={column}>{cell((row as Record<string, unknown>)[column])}</td>)}</tr>)}</tbody>
  </table></div>;
}

function Freshness({ answer }: { answer: Answer }) {
  if (!answer.freshness) return null;
  if (answer.freshness === 'unknown') return <p>Compatibility route: the gateway does not report freshness for this view.</p>;
  return <p>
    {answer.network} · epoch {answer.epoch} · indexed {answer.updated_at} · <strong>{answer.freshness === 'current' ? 'current' : 'stale tip'}</strong>
    {answer.history === 'unverified' && ' · history unverified'}
  </p>;
}

export function ExternalModelsView() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [kind, setKind] = useState<Kind>('chain');
  const [view, setView] = useState('');
  const [query, setQuery] = useState<Record<string, string>>({});
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/external-models', { cache: 'no-store' }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? `Request failed (${response.status}).`);
      setCatalog(body);
      setKind(body.chain ? 'chain' : 'offchain');
    }).catch((reason: Error) => setError(reason.message));
  }, []);

  const views = catalog?.[kind]?.views ?? [];
  const current = views.includes(view) ? view : views[0] ?? '';

  async function load(extra: Record<string, string> = {}) {
    setLoading(true);
    setError(null);
    const search = new URLSearchParams(Object.entries({ ...query, ...extra }).filter(([, value]) => value !== ''));
    try {
      const response = await fetch(`/api/external-models/${kind}/${current}?${search}`, { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) {
        setAnswer(null);
        setError(body.message ?? `Request failed (${response.status}).`);
        return;
      }
      setAnswer(body);
    } catch {
      setAnswer(null);
      setError('The CMS could not be reached.');
    } finally {
      setLoading(false);
    }
  }

  const submit = (event: FormEvent) => { event.preventDefault(); void load(); };
  const nextPage: Record<string, string> | null = answer && (kind === 'chain'
    ? answer.next_cursor ? { after: answer.next_cursor } : null
    : Array.isArray(answer.data) && answer.data.length === answer.limit ? { offset: String((answer.offset ?? 0) + (answer.limit ?? 0)) } : null);

  return <Gutter>
    <h1>External models</h1>
    <p>Read-only. Chain data is read live from the gateway; off-chain data is what the app's sync jobs imported. Nothing here can be edited.</p>
    {error && <p role="alert"><strong>{error}</strong></p>}
    {catalog && !catalog.chain && !catalog.offchain && <p>No external sources are configured for this deployment.</p>}
    {catalog && (catalog.chain || catalog.offchain) && <form onSubmit={submit}>
      <label> Source <select value={kind} onChange={(event) => { setKind(event.target.value as Kind); setAnswer(null); setQuery({}); }}>
        {catalog.chain && <option value="chain">Chain ({catalog.chain.network})</option>}
        {catalog.offchain && <option value="offchain">Off-chain sync</option>}
      </select></label>
      {' '}<label> View <select value={current} onChange={(event) => { setView(event.target.value); setAnswer(null); setQuery({}); }}>
        {views.map((name) => <option key={name} value={name}>{name}</option>)}
      </select></label>
      {(fields[kind][current] ?? []).map((name) => <label key={name}> {name} <input
        value={query[name] ?? ''} onChange={(event) => setQuery({ ...query, [name]: event.target.value.trim() })} /></label>)}
      {' '}<button type="submit" disabled={loading || !current}>{loading ? 'Loading…' : 'Load'}</button>
    </form>}
    {answer && <section>
      <Freshness answer={answer} />
      <Rows data={answer.data} />
      {nextPage && <button type="button" disabled={loading} onClick={() => void load(nextPage)}>Next page</button>}
    </section>}
  </Gutter>;
}
