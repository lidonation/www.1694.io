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

export function loadInventory(frontendRoot) {
  return specInventory(
    join(frontendRoot, 'cypress/e2e'),
    JSON.parse(
      readFileSync(join(frontendRoot, 'cypress/quarantine.json'), 'utf8'),
    ),
  );
}
