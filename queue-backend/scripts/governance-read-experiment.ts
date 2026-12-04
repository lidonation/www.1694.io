/** Local Preview experiment only; never imports or starts the application's modules. */
import 'reflect-metadata';
import { bech32 } from 'bech32';
import { performance } from 'node:perf_hooks';
import { cpus, totalmem } from 'node:os';
import { DataSource } from 'typeorm';
import { hash } from '../src/adder-shadow/adder-shadow.fixtures';
import {
  governanceFixture,
  readFixture as f,
} from '../src/adder-shadow/governance-read.fixtures';
import {
  commitStep,
  initShadow,
  shadowSchema,
} from '../src/adder-shadow/shadow-store';
import {
  governanceQueries,
  initGovernanceReads,
  isLoopbackHost,
  lineageQuery,
  readGovernance,
  refreshGovernanceSummary,
  relationshipQuery,
  searchPattern,
} from '../src/adder-shadow/governance-read';
import {
  ClickHouseGovernance,
  compareGovernanceAnswers,
  rebuildGovernanceColumnar,
} from '../src/adder-shadow/governance-columnar';
import { measureReads } from '../src/adder-shadow/governance-benchmark';
import type { GovernanceReadParameters } from '../src/adder-shadow/governance-read.types';

const positive = (text: string | undefined, fallback: number, max: number) => {
  const n = text === undefined ? fallback : Number(text);
  if (!Number.isSafeInteger(n) || n < 1 || n > max)
    throw new Error(`expected integer 1..${max}`);
  return n;
};

async function main() {
  const [command, arg] = process.argv.slice(2);
  const url = new URL(process.env.ADDER_READ_DATABASE_URL ?? '');
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !isLoopbackHost(url.hostname)
  )
    throw new Error('use an isolated loopback PostgreSQL URL');
  const schema = shadowSchema(process.env.ADDER_READ_SCHEMA ?? '');
  if (!schema.startsWith('adder_read_'))
    throw new Error('experiment schema must start with adder_read_');
  const db = await new DataSource({
    type: 'postgres',
    url: url.toString(),
    extra: { max: 8 },
  }).initialize();
  try {
    if (command === 'seed') {
      const count = positive(arg, 100, 10000);
      // Refuse to append synthetic rows to a previously initialized schema.
      const [exists] = await db.query<{ present: boolean }[]>(
        `SELECT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname=$1) AS present`,
        [schema],
      );
      if (exists.present)
        throw new Error('seed requires a fresh isolated schema');
      const at = performance.now();
      await initShadow(db, schema, 2, f.start);
      for (const second of [false, true]) {
        const block = second ? f.second : f.first;
        const governance = Array.from({ length: count }, (_, i) => {
          const tx = governanceFixture(block, second);
          const action = hash(`seed-action-${i}`);
          tx.txHash = second ? hash(`seed-next-${i}`) : action;
          tx.txIndex = i;
          const credential = hash(`seed-drep-${i}`).slice(0, 56);
          const key = bech32.encode(
            'drep',
            bech32.toWords(Buffer.from(credential, 'hex')),
          );
          const script = bech32.encode(
            'drep_script',
            bech32.toWords(Buffer.from(credential, 'hex')),
          );
          const voter = bech32.encode(
            'drep',
            bech32.toWords(Buffer.from('22' + credential, 'hex')),
          );
          const drepVoter = second ? key : voter;
          for (const p of tx.proposals)
            p.actionData = {
              newConstitution: p.index
                ? { prevActionId: { transactionId: action, govActionIdx: 0 } }
                : {},
            };
          for (const v of tx.votes) {
            v.govActionTxId = action;
            v.voterHash = credential;
            v.voterId =
              v.voterType === 'DRep'
                ? drepVoter
                : `${v.voterType}1synthetic${i}`;
          }
          for (const c of tx.drepCertificates) {
            c.drepHash = credential;
            c.drepId = c.drepId === f.key ? key : script;
          }
          for (const d of tx.voteDelegations) {
            d.stakeCredential = hash(`seed-stake-${i}`).slice(0, 56);
            d.drepId = second ? script : key;
            d.drepHash = credential;
          }
          return tx;
        });
        await commitStep(db, schema, {
          kind: 'forward',
          block,
          governance,
          position: second ? '2' : '1',
        });
      }
      await initGovernanceReads(db, schema);
      console.log(
        JSON.stringify({
          kind: 'synthetic-fixture',
          identities: count,
          seed: 'sha256/seed-*-index',
          buildMs: performance.now() - at,
          point: f.second,
        }),
      );
      return;
    }
    await initGovernanceReads(db, schema);
    const [tip] = await db.query<{ slot: string }[]>(
      `SELECT slot::text FROM ${schema}.blocks ORDER BY slot DESC LIMIT 1`,
    );
    if (!tip)
      throw new Error(
        'no canonical shadow blocks; seed or copy a verified Preview shadow first',
      );
    const p: GovernanceReadParameters = {
      slot: positive(
        process.env.ADDER_READ_SLOT,
        Number(tip.slot),
        Number.MAX_SAFE_INTEGER,
      ),
      stakeCredential:
        process.env.ADDER_READ_STAKE ?? hash('seed-stake-0').slice(0, 56),
      search: process.env.ADDER_READ_SEARCH ?? '',
      limit: 50,
    };
    if (command === 'read') {
      console.log(JSON.stringify(await readGovernance(db, schema, p)));
      return;
    }
    if (command === 'relationships') {
      console.log(
        JSON.stringify({
          paths: await db.query<Record<string, unknown>[]>(
            relationshipQuery(schema),
            [p.stakeCredential, p.slot],
          ),
          lineage: await db.query<Record<string, unknown>[]>(
            lineageQuery(schema),
            [arg ?? hash('seed-action-0'), 1, p.slot, 50],
          ),
        }),
      );
      return;
    }
    if (command !== 'benchmark' && command !== 'compare')
      throw new Error(
        'commands: seed [identities], read, relationships [actionTx], compare, benchmark [iterations]',
      );
    // Summaries answer only the canonical tip; fail clearly instead of as a summary mismatch.
    if (p.slot !== Number(tip.slot))
      throw new Error(
        `compare/benchmark require ADDER_READ_SLOT=${tip.slot} (tip)`,
      );
    const ch = new ClickHouseGovernance(
      process.env.ADDER_READ_CLICKHOUSE_URL ?? '',
      schema,
    );
    // One generation per run: the owned database is recreated so storage covers only it.
    await ch.drop();
    await ch.init();
    let at = performance.now();
    await refreshGovernanceSummary(db, schema);
    const summaryBuildMs = performance.now() - at;
    at = performance.now();
    const generation = await rebuildGovernanceColumnar(db, schema, ch);
    const columnarBuildMs = performance.now() - at;
    const expected = await readGovernance(db, schema, p);
    if (
      !compareGovernanceAnswers(
        expected,
        await readGovernance(db, schema, p, true),
      ) ||
      !compareGovernanceAnswers(expected, await ch.read(generation, p))
    )
      throw new Error(
        'answer mismatch or chain-point mismatch; benchmark prohibited',
      );
    if (command === 'compare') {
      console.log(
        JSON.stringify({ match: true, point: expected.point, generation }),
      );
      return;
    }
    const iterations = positive(arg, 50, 10000);
    const concurrency = positive(process.env.ADDER_READ_CONCURRENCY, 4, 8);
    const queries = governanceQueries(schema);
    const plans: Record<string, unknown> = {};
    const queryParams: Record<string, unknown[]> = {
      directory: [p.slot, searchPattern(p.search), p.limit],
      proposalVotes: [p.slot],
      delegationHistory: [p.slot, p.stakeCredential],
    };
    for (const [name, sql] of Object.entries(queries))
      plans[name] = await db.query<Record<string, unknown>[]>(
        `EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ${sql}`,
        queryParams[name],
      );
    plans.relationship = await db.query<Record<string, unknown>[]>(
      `EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ${relationshipQuery(schema)}`,
      [p.stakeCredential, p.slot],
    );
    plans.lineage = await db.query<Record<string, unknown>[]>(
      `EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ${lineageQuery(schema)}`,
      [hash('seed-action-0'), 1, p.slot, 50],
    );
    const workloads = {
      indexedPostgres: () => readGovernance(db, schema, p),
      summaryPostgres: () => readGovernance(db, schema, p, true),
      columnar: () => ch.read(generation, p),
    };
    const measurements: Record<string, unknown> = {};
    const clientBefore = process.resourceUsage();
    for (const [name, read] of Object.entries(workloads)) {
      for (let i = 0; i < 5; i++) await read();
      measurements[name] = await measureReads(read, concurrency, iterations);
      if (!compareGovernanceAnswers(expected, await read()))
        throw new Error('answers changed during benchmark; run invalid');
    }
    const storage = await db.query<{ bytes: string }[]>(
      `SELECT COALESCE(sum(pg_total_relation_size(c.oid)),0)::text AS bytes
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1 AND c.relkind IN ('r','m')`,
      [schema],
    );
    const columnarStorage = await ch.request(
      `SELECT toString(sum(bytes_on_disk)) AS bytes FROM system.parts WHERE database={db:String} AND active FORMAT JSONEachRow`,
      { db: ch.database },
    );
    console.log(
      JSON.stringify({
        verdict: 'INCOMPLETE — no performance recommendation',
        provenance:
          'synthetic unless supplied with independently verified canonical data',
        environment: {
          node: process.version,
          platform: process.platform,
          cpus: cpus().length,
          cpu: cpus()[0]?.model,
          totalMemory: totalmem(),
          postgres: await db.query<{ version: string }[]>('SELECT version()'),
          clickhouse: (await ch.request('SELECT version()')).trim(),
        },
        cache:
          'warm: 5 untimed read bundles per candidate; OS/server cold cache not measured',
        concurrentIngestion: false,
        parameters: p,
        point: expected.point,
        generation,
        answersMatch: true,
        summaryBuildMs,
        columnarBuildMs,
        storage,
        columnarStorage,
        measurements,
        plans,
        clientResourceUsage: {
          before: clientBefore,
          after: process.resourceUsage(),
        },
        missing: [
          'stake/turnout and voting-power facts',
          'representative Preview dataset and independent range verification',
          'approved targets',
          'current application-table baseline',
          'concurrent ingestion and transactional impact',
          'cold-cache runs',
          'database CPU/RSS/disk IO time series',
          'freshness lag',
          'operational cost',
        ],
      }),
    );
  } finally {
    await db.destroy();
  }
}
void main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : 'experiment failed');
  process.exitCode = 1;
});
