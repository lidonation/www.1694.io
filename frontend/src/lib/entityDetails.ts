import { z } from 'zod';

/** The details a manager edits (spec 17 §11.1), in the order the form shows them. */
export const reviewedDetailFields = ['name', 'logo', 'website'] as const;
export const immediateDetailFields = [
  'description',
  'x',
  'github',
  'cardano_forum',
] as const;
export const entityDetailFields = [
  ...reviewedDetailFields,
  ...immediateDetailFields,
] as const;
export type EntityDetailField = (typeof entityDetailFields)[number];
export type EntityTextField = Exclude<EntityDetailField, 'logo'>;
export const entityTextFields = entityDetailFields.filter(
  (field): field is EntityTextField => field !== 'logo',
);
export const entityLinkFields = [
  'website',
  'x',
  'github',
  'cardano_forum',
] as const;
export type EntityLinkField = (typeof entityLinkFields)[number];

export const isReviewedDetail = (field: EntityDetailField) =>
  (reviewedDetailFields as readonly string[]).includes(field);

/** The API's limits (#514); the server checks them again. */
export const entityDetailLimits = {
  name: 200,
  description: 280,
  link: 2048,
  logoBytes: 1_000_000,
  logoMinPixels: 256,
  logoMaxPixels: 16_777_216,
} as const;

const linkHosts: Record<EntityLinkField, readonly string[] | null> = {
  website: null,
  x: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'],
  github: ['github.com', 'www.github.com'],
  cardano_forum: ['forum.cardano.org'],
};

const logoValueSchema = z
  .object({ light: z.string(), dark: z.string().optional() })
  .loose();
export type EntityLogoValue = z.infer<typeof logoValueSchema>;

const field = z.enum(entityDetailFields);
const changeState = z.enum(['pending', 'superseded', 'approved', 'declined']);
export const entityDetailChangeSchema = z.object({
  id: z.string(),
  field,
  oldValue: z.unknown(),
  newValue: z.unknown(),
  submittedAt: z.string(),
  state: changeState,
  decidedAt: z.string().nullable(),
  reason: z.string().nullable(),
});
export type EntityDetailChange = z.infer<typeof entityDetailChangeSchema>;

export const entityDetailsSchema = z.object({
  published: z.array(
    z.object({
      field,
      value: z.unknown(),
      source: z.string(),
      recordedOn: z.string(),
    }),
  ),
  changes: z.array(entityDetailChangeSchema),
});
export type EntityDetails = z.infer<typeof entityDetailsSchema>;

export const queuedDetailChangeSchema = entityDetailChangeSchema.extend({
  entityId: z.string(),
  entitySlug: z.string(),
  entityName: z.string().nullable(),
});
export type QueuedDetailChange = z.infer<typeof queuedDetailChangeSchema>;
/** The review API's Changes waiting: one item per entity (spec 18 section 5.3). */
export const detailGroupsSchema = z.object({
  data: z.array(
    z.object({
      entity: z.object({
        id: z.string(),
        slug: z.string(),
        name: z.string(),
      }),
      changes: z.array(
        entityDetailChangeSchema.extend({ entityId: z.string() }),
      ),
    }),
  ),
  totalChanges: z.number().int().nonnegative(),
  currentPage: z.number().int().positive(),
  itemsPerPage: z.number().int().positive(),
  totalPages: z.number().int().nonnegative(),
});
/** Today's screen lists each change; the rebuilt screens (UI Build 13.33) show one item per entity. */
export const detailQueueFromGroups = ({
  data,
  totalChanges,
  ...page
}: z.infer<typeof detailGroupsSchema>): DetailQueue => ({
  ...page,
  totalItems: totalChanges,
  data: data.flatMap(({ entity, changes }) =>
    changes.map((change) => ({
      ...change,
      entitySlug: entity.slug,
      entityName: entity.name,
    })),
  ),
});
export const detailQueueSchema = z.object({
  data: z.array(queuedDetailChangeSchema),
  totalItems: z.number().int().nonnegative(),
  currentPage: z.number().int().positive(),
  itemsPerPage: z.number().int().positive(),
  totalPages: z.number().int().nonnegative(),
});
export type DetailQueue = z.infer<typeof detailQueueSchema>;

export const detailText = (value: unknown) =>
  typeof value === 'string' ? value : '';
export const detailLogo = (value: unknown): EntityLogoValue | null => {
  const parsed = logoValueSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};

/** Per field: what the public sees and the change still waiting, if any. */
export type DetailState = {
  published: unknown;
  pending: EntityDetailChange | null;
  /** The newest decided change, shown while nothing newer waits. */
  declined: EntityDetailChange | null;
};
export function detailStates(
  details: EntityDetails,
): Record<EntityDetailField, DetailState> {
  const states = Object.fromEntries(
    entityDetailFields.map((name) => [
      name,
      { published: undefined, pending: null, declined: null },
    ]),
  ) as Record<EntityDetailField, DetailState>;
  for (const row of details.published) states[row.field].published = row.value;
  const newest = [...details.changes].sort((a, b) =>
    b.submittedAt.localeCompare(a.submittedAt),
  );
  for (const name of entityDetailFields) {
    const latest = newest.find(
      (change) => change.field === name && change.state !== 'superseded',
    );
    if (latest?.state === 'pending') states[name].pending = latest;
    else if (latest?.state === 'declined') states[name].declined = latest;
  }
  return states;
}

export type EntityDetailsForm = Record<EntityTextField, string> & {
  logo: File | null;
  logoRights: boolean;
};

/** The form opens with what the manager last asked for: a value waiting, else the public one. */
export function detailsFormValues(
  states: Record<EntityDetailField, DetailState>,
): EntityDetailsForm {
  const values = Object.fromEntries(
    entityTextFields.map((name) => [
      name,
      detailText(states[name].pending?.newValue ?? states[name].published),
    ]),
  ) as Record<EntityTextField, string>;
  return { ...values, logo: null, logoRights: false };
}

export type DetailError =
  | 'required'
  | 'tooLong'
  | 'cannotClear'
  | 'https'
  | 'host'
  | 'logoType'
  | 'logoSize'
  | 'logoSmall'
  | 'logoLarge'
  | 'logoRights'
  | 'refused';
export type DetailErrors = Partial<Record<EntityDetailField, DetailError>>;

/** Characters as the API counts them: UTF-16 code units, like `String.length`. */
export const detailLength = (value: string) => value.length;

function linkError(name: EntityLinkField, value: string): DetailError | null {
  if (value.length > entityDetailLimits.link) return 'tooLong';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'https';
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    (url.port && url.port !== '443')
  )
    return 'https';
  const hosts = linkHosts[name];
  return hosts && !hosts.includes(url.hostname) ? 'host' : null;
}

// A description is kept exactly as written; links and the name lose outer spaces.
const comparable = (name: EntityTextField, value: string) =>
  name === 'description' ? value : value.trim();

/** Field errors for what would be sent; an empty result means it may be saved. */
export function validateDetails(
  form: EntityDetailsForm,
  baseline: EntityDetailsForm,
  logoIssue: DetailError | null = null,
): DetailErrors {
  const errors: DetailErrors = {};
  for (const name of entityTextFields) {
    const value = comparable(name, form[name]);
    if (value === comparable(name, baseline[name])) continue;
    if (!value.trim()) {
      // The API keeps a value until it is replaced: emptying one is refused, not ignored.
      if (baseline[name].trim())
        errors[name] = name === 'name' ? 'required' : 'cannotClear';
      continue;
    }
    if (name === 'name' || name === 'description') {
      if (detailLength(value) > entityDetailLimits[name])
        errors[name] = 'tooLong';
    } else {
      const issue = linkError(name, value);
      if (issue) errors[name] = issue;
    }
  }
  if (logoIssue) errors.logo = logoIssue;
  else if (form.logo && !form.logoRights) errors.logo = 'logoRights';
  return errors;
}

export type DetailsPatch = Partial<Record<EntityTextField, string>>;

/** Only what changed since the form opened. A description is sent exactly as written. */
export function detailsPatch(
  form: EntityDetailsForm,
  baseline: EntityDetailsForm,
): DetailsPatch {
  const patch: DetailsPatch = {};
  for (const name of entityTextFields) {
    const value = comparable(name, form[name]);
    if (value !== comparable(name, baseline[name]) && value.trim())
      patch[name] = value;
  }
  return patch;
}

export const hasDetailChanges = (
  form: EntityDetailsForm,
  baseline: EntityDetailsForm,
) =>
  form.logo !== baseline.logo ||
  entityTextFields.some(
    (name) => comparable(name, form[name]) !== comparable(name, baseline[name]),
  );

/** What a successful save did, in the words the page uses. */
export type SaveOutcome = {
  shown: EntityDetailField[];
  waiting: EntityDetailField[];
  withdrawn: EntityDetailField[];
};
export function saveOutcome(
  sent: DetailsPatch,
  logo: boolean,
  states: Record<EntityDetailField, DetailState>,
): SaveOutcome {
  const outcome: SaveOutcome = { shown: [], waiting: [], withdrawn: [] };
  const fields = entityDetailFields.filter((name) =>
    name === 'logo' ? logo : sent[name] !== undefined,
  );
  for (const name of fields) {
    if (!isReviewedDetail(name)) outcome.shown.push(name);
    else if (
      name !== 'logo' &&
      sent[name] === detailText(states[name].published).trim()
    )
      // Asking for the value the public already sees withdraws the change waiting.
      outcome.withdrawn.push(name);
    else outcome.waiting.push(name);
  }
  return outcome;
}

const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** A logo the API would refuse, read from the file's own header; null when it may be sent. */
export async function logoIssue(file: Blob): Promise<DetailError | null> {
  if (file.size > entityDetailLimits.logoBytes) return 'logoSize';
  const head = new Uint8Array(await file.slice(0, 24).arrayBuffer());
  if (
    head.length < 24 ||
    pngSignature.some((byte, index) => head[index] !== byte)
  )
    return 'logoType';
  const view = new DataView(head.buffer);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (
    width < entityDetailLimits.logoMinPixels ||
    height < entityDetailLimits.logoMinPixels
  )
    return 'logoSmall';
  if (width * height > entityDetailLimits.logoMaxPixels) return 'logoLarge';
  return null;
}
