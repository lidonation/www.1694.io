import type { BreadcrumbItem } from '@/components/ui/navigation.types';
import type { Locale } from '@/constants/locales';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import type { ActionRead } from '@/services/requests/governanceActions.contract';
import { canonicalGovernanceActionId } from './governanceActionId';
import { governanceActionPath } from './governanceActionRoute';
import { shownActionTitle } from './governanceActionTitle';
import { publicOrigin } from './publicMetadata';
import { userMarkdownPlainText } from './userMarkdown';
import {
  actionTypeNodeId,
  pageGraph,
  type GraphNode,
} from './webpageStructuredData';

/** The words of the type and status badges; null for a badge the page leaves out. */
type ActionBadgeLabels = { type: string | null; status: string | null };

/**
 * One `@id` per action, the same in every language and for every form of its
 * ID. Null for an ID that is not a governance action.
 */
export function governanceActionNodeId(id: string): string | null {
  const canonical = canonicalGovernanceActionId(id);
  return (
    canonical && `${publicOrigin()}${governanceActionPath}/${canonical}#action`
  );
}

// Only a document that matches its on-chain hash is the submitter's own words.
function publishedText({ title, anchor }: GovernanceActionDetailRecord) {
  if (anchor.state !== 'match') return { title: null, abstract: null };
  return {
    title: title?.trim() || null,
    abstract: anchor.abstract && userMarkdownPlainText(anchor.abstract),
  };
}

const enactedForce = {
  in_force: 'InForce',
  partially_in_force: 'PartiallyInForce',
  not_in_force: 'NotInForce',
} as const;

/**
 * Whether the action is law on Cardano, or null when we cannot say. An Info
 * action is only recorded, and a treasury withdrawal is completed once paid, so
 * neither has force after it.
 */
function legalForce({
  type,
  status,
  stale,
  force,
}: GovernanceActionDetailRecord) {
  if (!type || type === 'info' || stale === true) return null;
  if (status !== 'enacted') return 'https://schema.org/NotInForce';
  return force ? `https://schema.org/${enactedForce[force.state]}` : null;
}

/** The earlier actions this one replaced, wholly or in part. */
const replaced = (
  { force }: GovernanceActionDetailRecord,
  effect: 'repeals' | 'amends',
) =>
  force?.replaces.flatMap((action) =>
    action.effect === effect
      ? [{ '@id': governanceActionNodeId(action.id) }]
      : [],
  );

// The lifecycle steps show these as days, and schema.org asks for a day.
const day = (point: { date?: string | null } | null) =>
  point?.date?.slice(0, 10);

function actionSubject(
  record: GovernanceActionDetailRecord,
  labels: ActionBadgeLabels,
): GraphNode | null {
  const id = governanceActionNodeId(record.id);
  if (!id) return null;
  const { title, abstract } = publishedText(record);
  const { ratification, enactment } = record.lifecycle;
  return {
    '@type': 'Legislation',
    '@id': id,
    name: title,
    identifier: record.id,
    abstract,
    datePublished: record.submissionDate,
    legislationIdentifier: record.id,
    // The type's public definition, under the name the badge gives it.
    legislationType: record.type &&
      labels.type && {
        '@type': 'CategoryCode',
        '@id': actionTypeNodeId(record.type),
        name: labels.type,
      },
    // The rules come from the Cardano constitution, not from a state.
    legislationJurisdiction: 'Cardano',
    legislationDate: day(ratification),
    legislationDateOfApplicability: day(enactment),
    legislationLegalForce: legalForce(record),
    legislationRepeals: replaced(record, 'repeals'),
    legislationAmends: replaced(record, 'amends'),
    // The page warns that a stale status may have changed; markup cannot.
    creativeWorkStatus: record.stale === true ? null : labels.status,
  };
}

/** The action page's schema.org markup, or null when nothing may be published. */
export function governanceActionPageGraph({
  locale,
  indexable,
  result,
  labels,
  trail,
}: {
  locale: Locale;
  indexable: boolean;
  result: ActionRead<GovernanceActionDetailRecord>;
  labels: ActionBadgeLabels;
  /** The items of the visible breadcrumb. */
  trail: readonly BreadcrumbItem[];
}) {
  // Checked before the abstract is parsed, so an unlisted page does no work.
  if (!indexable || result.kind !== 'ok') return null;
  const record = result.data;
  return pageGraph({
    locale,
    path: `${governanceActionPath}/${record.id}`,
    indexable,
    // The title the visitor sees, even beside a warning that it was changed.
    name: shownActionTitle(record)?.trim() || null,
    // Written by whoever submitted the action, in a language we do not know.
    inLanguage: null,
    trail,
    mainEntity: actionSubject(record, labels),
  });
}
