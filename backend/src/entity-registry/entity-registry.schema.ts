import { z } from 'zod';

const text = z.string().trim().min(1).max(20000);
export const entitySlugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const entityId = z.string().regex(/^ent_[a-z0-9]+(?:[_-][a-z0-9]+)*$/);
const date = z.iso.date();
export const entityNetworkSchema = z.enum(['mainnet', 'preview', 'preprod']);
const network = entityNetworkSchema;
const slug = entitySlugSchema;
export const httpUrl = z
  .string()
  .url()
  .refine((v) => /^https?:\/\//.test(v), 'HTTP(S) URL required');
const logoPath = z
  .string()
  .regex(/^\/images\/funding-groups\/[a-z0-9-]+\.(?:png|svg|webp)$/);
export const entityLogoSchema = z.strictObject({
  light: logoPath,
  dark: logoPath,
  icon: logoPath.nullable(),
  sources: z.array(httpUrl).min(1),
  fetchedAt: date,
  permission: text,
  lightTreatment: text,
  darkTreatment: text,
});
const detail = z
  .strictObject({
    field: z.enum([
      'name',
      'description',
      'logo',
      'website',
      'x',
      'github',
      'cardano_forum',
    ]),
    value: z.union([text, entityLogoSchema]),
    source: z.enum(['public_record', 'entity']),
    recordedOn: date,
    evidence: text,
  })
  .superRefine((d, ctx) => {
    if ((d.field === 'logo') !== (typeof d.value === 'object'))
      ctx.addIssue({
        code: 'custom',
        message: 'Only logo details hold an object',
      });
    if (
      ['website', 'x', 'github', 'cardano_forum'].includes(d.field) &&
      !httpUrl.safeParse(d.value).success
    )
      ctx.addIssue({ code: 'custom', message: 'Links require HTTP(S)' });
  });
export const entityTieBasisSchema = z.enum([
  'action_metadata',
  'public_record',
  'lido_nation',
]);
const sourced = {
  basis: entityTieBasisSchema,
  recordedOn: date,
  evidence: text,
};
const tie = { network, ...sourced };
/** A record about who works with whom names a source that a reader can open. */
export const linkedSource = {
  ...sourced,
  evidence: text.regex(/https?:\/\/\S/, 'Evidence needs a web address'),
};
export const period = {
  startedOn: date.optional(),
  endedOn: date.optional(),
};
export const inOrder = (p: { startedOn?: string; endedOn?: string }) =>
  !(p.startedOn && p.endedOn && p.endedOn < p.startedOn);
export const OUT_OF_ORDER = 'It ends before it starts';
export const refuseDuplicates =
  (ctx: z.RefinementCtx) => (values: string[], name: string) => {
    if (new Set(values).size !== values.length)
      ctx.addIssue({ code: 'custom', message: `Duplicate ${name}` });
  };
/** The entity is the `kind` of the entity in `of`. */
const relationship = z
  .strictObject({
    kind: z.enum(['investor', 'subcontractor', 'parent', 'member']),
    of: entityId,
    ...period,
    ...linkedSource,
  })
  .refine(inOrder, OUT_OF_ORDER);
/** Administering a withdrawal is not receiving it; only a recipient tie carries money. */
export const entityTieRoleSchema = z.enum(['recipient', 'administrator']);
const ACTION_REF = /^[a-f0-9]{64}#(?:0|[1-9][0-9]*)$/;
const action = z.strictObject({
  ...tie,
  actionRef: z.string().regex(ACTION_REF),
  role: entityTieRoleSchema.optional(),
});
const proposal = z.strictObject({
  ...tie,
  proposalSource: text,
  proposalId: text,
});
/**
 * Awards that no funding group holds. A group's award is named by the group's slug, as in a
 * proposal tie; a slug has no underscore, so these two can never be one.
 */
export const TREASURY_AWARD = 'cardano_treasury';
export const CATALYST_AWARD = 'project_catalyst';
const award = z
  .strictObject({
    ...tie,
    awardSource: z.union([z.enum([TREASURY_AWARD, CATALYST_AWARD]), slug]),
    awardId: text,
    status: z.enum(['suggested', 'confirmed']),
    reviewer: text.optional(),
    reviewedOn: date.optional(),
  })
  .superRefine((a, ctx) => {
    const refuse = (message: string) =>
      ctx.addIssue({ code: 'custom', message });
    if (a.status === 'confirmed' && !(a.reviewer && a.reviewedOn))
      refuse('A confirmed link names its reviewer and the date');
    if (a.status === 'suggested' && (a.reviewer || a.reviewedOn))
      refuse('A suggested link has no reviewer');
    if (a.awardSource === TREASURY_AWARD && !ACTION_REF.test(a.awardId))
      refuse('A treasury award is named by its governance action');
    if (a.awardSource === CATALYST_AWARD && a.network !== 'mainnet')
      refuse('Project Catalyst awards are on mainnet');
  });
const workItem = {
  ...sourced,
  /** Several entities are paid to work on it, so its activity is credited to none of them. */
  shared: z.boolean().optional(),
  awards: z.array(award).optional(),
};
export const REPOSITORY_REF =
  /^[a-z0-9][a-z0-9-]{0,38}\/(?!\.{1,2}$)[a-z0-9._-]{1,100}$/;
// GitHub ignores case, so names are kept in lower case and one repository has one spelling.
const work = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('github_organisation'),
    ref: z.string().regex(/^[a-z0-9][a-z0-9-]{0,38}$/),
    ...workItem,
    /** An organisation brings in all its public repositories except these. */
    leftOut: z
      .array(
        z.strictObject({
          repository: z.string().regex(/^(?!\.{1,2}$)[a-z0-9._-]{1,100}$/),
          reason: text,
          recordedOn: date,
        }),
      )
      .optional(),
  }),
  z.strictObject({
    kind: z.literal('github_repository'),
    ref: z.string().regex(REPOSITORY_REF),
    ...workItem,
  }),
  z.strictObject({
    kind: z.literal('leaderboard_app'),
    /** The app's `label` in cardano.org's tx-stats.json. */
    ref: z.string().regex(/^[a-z0-9$][^\sA-Z]{0,99}$/),
    ...workItem,
  }),
]);
export type EntityWork = z.infer<typeof work>;
export const WORK_KINDS = [
  'github_organisation',
  'github_repository',
  'leaderboard_app',
] as const satisfies readonly EntityWork['kind'][];
export type WorkKind = (typeof WORK_KINDS)[number];
/** Code and leaderboard apps are looked for separately: a company can have one without the other. */
export const workTypeOf = (kind: EntityWork['kind']) =>
  kind === 'leaderboard_app' ? 'leaderboard_app' : 'code';
const nothingFound = z.strictObject({
  type: z.enum(['code', 'leaderboard_app']),
  recordedOn: date,
  lookedIn: text,
});
const drep = z.union([
  z.strictObject({ ...tie, drepId: text }),
  // Catalogues up to v3 kept no evidence for a link.
  z.strictObject({ network, drepId: text }),
]);
/** Entities whose official logo Lido Nation approved for the public record (spec 17 section 6.1). */
export const PUBLIC_RECORD_LOGO_ENTITIES = [
  'ent_intersect',
  'ent_amaru',
  'ent_cardano_builder_dao',
  'ent_alphagrowth',
  // Approved 2026-12-17.
  'ent_cardano_foundation',
  'ent_input_output',
  'ent_txpipe',
  'ent_blink_labs',
  'ent_hlabs',
  'ent_mlabs',
  'ent_vacuumlabs',
  'ent_tweag',
  'ent_lantr',
  'ent_eternl',
  'ent_opshin',
  'ent_pycardano',
  'ent_bloxbean',
  'ent_zkfold',
  // Approved 2026-12-21 (catalogue v2).
  'ent_adalink',
  'ent_adastat',
  'ent_adaverse',
  'ent_anastasia_labs',
  'ent_andamio',
  'ent_antler',
  'ent_anvil',
  'ent_anzens',
  'ent_appold',
  'ent_areta',
  'ent_artes_juris',
  'ent_bloxico',
  'ent_breezing',
  'ent_brick_towers',
  'ent_chainport',
  'ent_clarity',
  'ent_cornaro_labs',
  'ent_dcspark',
  'ent_disruptive_elements',
  'ent_dquadrant',
  'ent_dripdropz',
  'ent_emurgo',
  'ent_ensurable_systems',
  'ent_eryx',
  'ent_five_binaries',
  'ent_flowdesk',
  'ent_gero',
  'ent_giiyo_tech',
  'ent_gimbalabs',
  'ent_indigo_foundation',
  'ent_kora_labs',
  'ent_ledger',
  'ent_lido_nation',
  'ent_liqwid_labs',
  'ent_matou_collective',
  'ent_mayz',
  'ent_nft_dao',
  'ent_nftcdn',
  'ent_no_witness_labs',
  'ent_nufi',
  'ent_obsidian_systems',
  'ent_openeden',
  'ent_pacific_meta',
  'ent_photrek',
  'ent_protofire',
  'ent_rare_network',
  'ent_reitcircles',
  'ent_scrib3',
  'ent_selfdriven',
  'ent_socious',
  'ent_storm_partners',
  'ent_strica',
  'ent_sundaeswap_labs',
  'ent_syncgovhub',
  'ent_tapdano',
  'ent_vespr',
  'ent_wachsman',
  'ent_wada',
  'ent_wanchain',
  'ent_wedeliver',
  'ent_wingriders',
  'ent_wirex',
  'ent_wolfram_blockchain_labs',
  'ent_wormhole',
  'ent_olympus_insights',
  'ent_se7en_labs',
  'ent_atlas_defi',
  'ent_charli3',
  'ent_dexhunter',
  'ent_dia',
  'ent_directed',
  'ent_fluidtokens',
  'ent_iagon',
  'ent_l4va',
  'ent_meshjs',
  'ent_minswap',
  'ent_muesliswap',
  'ent_nmkr',
  'ent_pagfinance',
  'ent_plastiks',
  'ent_sidan_lab',
  'ent_sustainable_ada',
  'ent_trivolve_tech',
  'ent_via_labs',
  // Approved 2026-12-28 with the Cardano Builder DAO members.
  'ent_atrium_lab',
  'ent_bankfi',
  'ent_begin_wallet',
  'ent_big_blymp',
  'ent_bodega_labs',
  'ent_cexplorer',
  'ent_cswap',
  'ent_ikigai_technologies',
  'ent_metera_protocol',
  'ent_newm_foundation',
  'ent_nuvola_digital',
  'ent_orcfax',
  'ent_snek_foundation',
  'ent_splash_labs',
  'ent_strike_finance',
  'ent_taptools',
  'ent_utxo_ag',
  'ent_utxos',
  'ent_walkers',
  'ent_xray_network',
  // Approved 2026-12-28 with the Amaru contributors.
  'ent_antithesis',
  'ent_draper_dragon',
  'ent_cyber_castellum',
  'ent_open_the_lead',
];
/** Addresses under `/entities` that are not an entity's. */
const RESERVED_SLUGS = ['network'];
export const entityCatalogueSchema = z
  .strictObject({
    version: text,
    entities: z
      .array(
        z.strictObject({
          id: entityId,
          slug,
          kind: z.enum([
            'organisation',
            'company',
            'open_source_project',
            'dao',
            'member_based_organisation',
            'community_group',
            'person',
          ]),
          details: z.array(detail).min(1),
          actions: z.array(action),
          proposals: z.array(proposal),
          groups: z.array(slug),
          dreps: z.array(drep),
          // Optional without a default: the checksum of an older catalogue must not change.
          work: z.array(work).optional(),
          /** We looked and found no work of this type. Absent means that nobody has looked. */
          nothingFound: z.array(nothingFound).optional(),
          relationships: z.array(relationship).optional(),
        }),
      )
      .min(1),
  })
  .superRefine((c, ctx) => {
    const unique = refuseDuplicates(ctx);
    unique(
      c.entities.map((e) => e.id),
      'entity id',
    );
    unique(
      c.entities.map((e) => e.slug),
      'slug',
    );
    unique(
      c.entities.flatMap((e) =>
        (e.relationships ?? []).map((r) =>
          JSON.stringify([r.kind, ...[e.id, r.of].sort()]),
        ),
      ),
      'relationship',
    );
    for (const e of c.entities) {
      if (RESERVED_SLUGS.includes(e.slug))
        ctx.addIssue({
          code: 'custom',
          message: `${e.slug} is an address of the site, not of an entity`,
        });
      if (e.relationships?.some((r) => r.of === e.id))
        ctx.addIssue({
          code: 'custom',
          message: `${e.slug} is related to itself`,
        });
      unique(
        e.details.map((d) => d.field),
        `${e.slug} detail`,
      );
      if (!e.details.some((d) => d.field === 'name'))
        ctx.addIssue({ code: 'custom', message: `${e.slug}: name required` });
      if (
        e.details.some((d) => d.field === 'logo') &&
        !PUBLIC_RECORD_LOGO_ENTITIES.includes(e.id)
      )
        ctx.addIssue({
          code: 'custom',
          message: `${e.slug}: no public-record logo permission`,
        });
      unique(
        e.actions.map((a) => JSON.stringify([a.network, a.actionRef])),
        `${e.slug} action`,
      );
      unique(
        e.proposals.map((p) =>
          JSON.stringify([p.network, p.proposalSource, p.proposalId]),
        ),
        `${e.slug} proposal`,
      );
      unique(e.groups, `${e.slug} group`);
      unique(
        e.dreps.map((d) => JSON.stringify([d.network, d.drepId])),
        `${e.slug} DRep`,
      );
      unique(
        (e.work ?? []).map((w) => `${w.kind} ${w.ref}`),
        `${e.slug} work item`,
      );
      for (const w of e.work ?? []) {
        unique(
          (w.awards ?? []).map((a) =>
            JSON.stringify([a.network, a.awardSource, a.awardId]),
          ),
          `${e.slug} award of ${w.ref}`,
        );
        if (w.kind === 'github_organisation')
          unique(
            (w.leftOut ?? []).map((l) => l.repository),
            `${e.slug} repository left out of ${w.ref}`,
          );
      }
      unique(
        (e.nothingFound ?? []).map((n) => n.type),
        `${e.slug} "nothing found"`,
      );
      for (const { type } of e.nothingFound ?? [])
        if (e.work?.some((w) => workTypeOf(w.kind) === type))
          ctx.addIssue({
            code: 'custom',
            message: `${e.slug} has both ${type} and "nothing found" for it`,
          });
      const leftOut = new Set(
        (e.work ?? []).flatMap((w) =>
          w.kind === 'github_organisation'
            ? (w.leftOut ?? []).map((l) => `${w.ref}/${l.repository}`)
            : [],
        ),
      );
      for (const w of e.work ?? [])
        if (w.kind === 'github_repository' && leftOut.has(w.ref))
          ctx.addIssue({
            code: 'custom',
            message: `${e.slug} both lists and leaves out ${w.ref}`,
          });
    }
  });
export type EntityCatalogue = z.infer<typeof entityCatalogueSchema>;
export const recordEntrySchema = z.strictObject({
  entityId,
  change: text,
  author: z.enum(['The entity', 'Lido Nation', 'Public record']),
  reason: z.string().trim().min(1).max(1000).optional(),
});
export type EntityRecordEntry = z.infer<typeof recordEntrySchema>;

/** Published logos use the catalogue contract but never expose extra database properties. */
const uploadedLogoPath = z
  .string()
  .regex(/^\/entity-logos\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
export const publicEntityLogoSchema = z.union([
  entityLogoSchema.strip(),
  z.object({
    light: uploadedLogoPath,
    dark: uploadedLogoPath,
    icon: uploadedLogoPath,
    sources: z.array(httpUrl),
    fetchedAt: date,
    permission: text,
    lightTreatment: text,
    darkTreatment: text,
  }),
]);
