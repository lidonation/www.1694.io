import { z } from 'zod';

export const WORKSTREAMS_ID = 'ongoing-workstreams';
export const sectionNames = [
  'Constitution',
  'Constitutional committee',
  'Hard forks',
  'Leios and the guardrails',
  'Treasury and budget',
  'Research funded by the treasury',
  'Governance proposals in the CIP process',
];
export const statusKinds = {
  'In force': 'success',
  Enacted: 'success',
  Expired: 'neutral',
  Replaced: 'neutral',
  Proposed: 'info',
  Open: 'info',
  Merged: 'success',
  'In progress': 'info',
  'Not found': 'warning',
};
const text = z.string().trim().min(1);
const address = z.url({ protocol: /^https$/ });
const source = z.strictObject({ label: text, url: address });
export const carrierSchema = z.strictObject({
  slug: text,
  name: text,
  address,
  page: z
    .string()
    .regex(/^\/cardano-mbos-groups\/[a-z0-9-]+$/)
    .optional(),
  projectOf: text.optional(),
  logo: z
    .string()
    .regex(/^\/images\/[a-zA-Z0-9/_.-]+$/)
    .optional(),
});
const itemSchema = z.strictObject({
  workstream: text,
  group: z.union([text, z.strictObject({ name: text, address })]),
  detail: text,
  status: z.enum(Object.keys(statusKinds)),
  source: z.array(source).min(1),
  checked: z.iso.date(),
  attributionNote: text.optional(),
});
const schema = z.strictObject({
  compiled: z.iso.date(),
  sections: z
    .array(
      z.strictObject({
        heading: text,
        items: z.array(itemSchema).min(1),
      }),
    )
    .length(sectionNames.length),
});

// Apply the same read-only identity boundary on both sides of the CMS API.
export function editorialParser(carriers, bundled) {
  const identities = new Set(
    bundled.sections.flatMap(({ items }) =>
      items.flatMap(({ group }) =>
        typeof group === 'string' ? [] : [JSON.stringify(group)],
      ),
    ),
  );
  return (value) => {
    const content = parseWorkstreams(value, carriers);
    for (const { items } of content.sections) {
      for (const { group } of items) {
        if (typeof group !== 'string' && !identities.has(JSON.stringify(group)))
          throw new Error(
            'Use a carrier slug or an existing inline attribution; carrier identities are read-only.',
          );
      }
    }
    return content;
  };
}

export function parseWorkstreams(value, carriers) {
  const groups = z.array(carrierSchema).parse(carriers);
  if (new Set(groups.map((g) => g.slug)).size !== groups.length)
    throw new Error('Duplicate carrier slug');
  const result = schema.parse(value);
  result.sections.forEach((section, index) => {
    if (section.heading !== sectionNames[index])
      throw new Error(
        'Workstream sections must retain the seven design headings in order',
      );
    if (
      new Set(section.items.map((item) => item.workstream)).size !==
      section.items.length
    )
      throw new Error('Duplicate workstream in section');
    for (const item of section.items) {
      if (
        typeof item.group === 'string' &&
        !groups.some((g) => g.slug === item.group)
      )
        throw new Error(`Unknown carrying group: ${item.group}`);
      if (
        typeof item.group === 'object' &&
        groups.some(
          (g) => g.name.toLowerCase() === item.group.name.toLowerCase(),
        )
      )
        throw new Error(
          'Use the carrying group slug instead of copying its identity',
        );
      if (item.checked > result.compiled)
        throw new Error('Checked date cannot be after compilation');
    }
  });
  for (const group of groups) {
    const visited = new Set([group.slug]);
    let parent = group.projectOf;
    while (parent) {
      if (visited.has(parent))
        throw new Error(`Cyclic parent group: ${parent}`);
      visited.add(parent);
      const record = groups.find((g) => g.slug === parent);
      if (!record) throw new Error(`Unknown parent group: ${parent}`);
      parent = record.projectOf;
    }
  }
  return result;
}
