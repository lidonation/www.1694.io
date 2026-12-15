import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function specInventory(root, quarantine) {
  const specs = readdirSync(root, { recursive: true })
    .filter((file) => /\.cy\.[jt]sx?$/.test(file))
    .sort();
  const excluded = new Set();
  for (const entry of quarantine) {
    if (
      !specs.includes(entry.spec) ||
      excluded.has(entry.spec) ||
      !entry.reason?.trim() ||
      !/^https:\/\/gitlab\.2lovelaces\.io\/voltaire\/www\.1694\.io\/-\/work_items\/\d+$/.test(
        entry.ticket,
      )
    ) {
      throw new Error(`Invalid or duplicate quarantine entry: ${entry.spec}`);
    }
    excluded.add(entry.spec);
  }
  const active = specs.filter((spec) => !excluded.has(spec));
  if (!active.length) throw new Error('No active Cypress specs');
  return { active, quarantine };
}

// Splits active specs into `total` shards of similar runtime (longest first,
// each onto the lightest shard) and returns the 1-based `index` shard. Every
// spec lands in exactly one shard, so the shards together run the full suite.
// Optional seconds of setup unique to a spec are separate from Cypress timings.
export function shardSpecs(active, timings, index, total, overheads = {}) {
  if (!Number.isInteger(total) || total < 1)
    throw new Error(`Invalid shard total: ${total}`);
  if (!Number.isInteger(index) || index < 1 || index > total)
    throw new Error(`Invalid shard index: ${index} of ${total}`);
  const known = active
    .map((spec) => timings[spec])
    .filter((seconds) => typeof seconds === 'number')
    .sort((a, b) => a - b);
  const fallback = known.length ? known[Math.floor(known.length / 2)] : 1;
  const weight = (spec) =>
    (typeof timings[spec] === 'number' ? timings[spec] : fallback) +
    (overheads[spec] ?? 0);
  const shards = Array.from({ length: total }, () => ({ load: 0, specs: [] }));
  const ordered = [...active].sort(
    (a, b) => weight(b) - weight(a) || a.localeCompare(b),
  );
  for (const spec of ordered) {
    const lightest = shards.reduce((min, shard) =>
      shard.load < min.load ? shard : min,
    );
    lightest.specs.push(spec);
    lightest.load += weight(spec);
  }
  return shards[index - 1].specs.sort();
}

export function loadTimings(frontendRoot) {
  return JSON.parse(
    readFileSync(join(frontendRoot, 'cypress/spec-timings.json'), 'utf8'),
  );
}

export function loadInventory(frontendRoot) {
  return specInventory(
    join(frontendRoot, 'cypress/e2e'),
    JSON.parse(
      readFileSync(join(frontendRoot, 'cypress/quarantine.json'), 'utf8'),
    ),
  );
}
