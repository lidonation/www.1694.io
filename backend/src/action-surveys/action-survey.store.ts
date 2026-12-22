import { blake2bHex } from 'blakejs';
import {
  actionRef,
  type GatewayAction,
  type GatewayActions,
} from '../governance/gateway-actions';
import {
  COMMITTEE_MEMBER,
  DREP,
  OFFLINE_SURVEY_ROLES,
  STAKE_POOL,
  STAKEHOLDER,
} from './action-surveys.contract';
import {
  formerPresentationTitles,
  presentation,
  presentationTitle,
} from './definition-transaction';
import {
  surveyKey,
  type GatewaySurvey,
  type GatewaySurveys,
  type SurveyDetail,
} from './gateway-surveys';
import { choose, chooseRole, mapChoices, type Candidate } from './selection';

/** Where surveys come from: the gateway, and the platform key that owns ours. */
export interface SurveySource {
  surveys: GatewaySurveys;
  /** Platform payment key hash; null when no platform wallet is configured. */
  owner: string | null;
}

export interface Action {
  id: string;
  ref: string;
  expiry: number;
  grace_open: boolean;
  /** A linked survey's content document could not be read and checked yet. */
  anchor_pending: boolean;
  linked: Candidate | null;
  platform: Candidate | null;
  extension: Candidate | null;
  published: boolean;
  extension_published: boolean;
}

/** A CIP-179 link may still change the survey this long after submission. */
const GRACE_MS = 6 * 60 * 60_000;

const graceOpen = (action: GatewayAction, now = Date.now()) =>
  action.submitted_at !== null &&
  new Date(action.submitted_at).getTime() + GRACE_MS > now;

/** Open for voting at `epoch`: not yet expired, ratified, enacted or dropped. */
export const isOpen = (action: GatewayAction, epoch: number) =>
  action.expiration !== null &&
  action.expiration >= epoch &&
  action.ratified_epoch === null &&
  action.enacted_epoch === null &&
  action.dropped_epoch === null &&
  action.expired_epoch === null;

const submittedTime = (action: GatewayAction) =>
  action.submitted_at === null
    ? Infinity
    : new Date(action.submitted_at).getTime();

/** Every document hash a platform survey of this action may carry. */
export const presentationHashes = (ref: string) =>
  [presentationTitle(ref), ...formerPresentationTitles(ref)].map((title) =>
    blake2bHex(presentation(ref, title), undefined, 32),
  );

export const usable = (s: GatewaySurvey, expiry: number) =>
  s.valid &&
  s.cancellation === null &&
  s.spec_version === 5 &&
  s.submission_mode === 0 &&
  s.end_epoch === expiry;

const extensionOnly = (roles: number[] | null) =>
  !!roles?.length &&
  roles.every((role) =>
    (OFFLINE_SURVEY_ROLES as readonly number[]).includes(role),
  );

/**
 * The Yes/No/Abstain question a survey can carry a Voting Center signal on, or
 * null. `pending` when the labels live in a content document not read yet.
 */
export async function candidateFor(
  surveys: GatewaySurveys,
  survey: SurveyDetail,
  expiry: number,
): Promise<Candidate | 'pending' | null> {
  if (!usable(survey, expiry)) return null;
  const single = survey.questions.filter(
    (q) => q.type_tag === 1 && q.option_count === 3,
  );
  const [question] = single;
  if (
    single.length !== 1 ||
    survey.questions.some(
      (q) => q.required && q.question_index !== question.question_index,
    )
  )
    return null;
  let labels: unknown = question.options;
  if (labels === null) {
    if (!survey.content_anchor) return null;
    const document = await surveys.contentDocument(survey.content_anchor);
    if (document === null) return 'pending';
    labels = (document as { questions?: { options?: unknown }[] })?.questions?.[
      question.question_index
    ]?.options;
  }
  const mapping = mapChoices(question.question_index, labels);
  return mapping
    ? {
        txHash: survey.tx_hash,
        index: survey.survey_index,
        roles: survey.eligible_roles ?? [],
        ...mapping,
      }
    : null;
}

/** A platform survey carries the fixed Yes/No/Abstain question 0. */
export const platformCandidate = (survey: GatewaySurvey): Candidate => ({
  txHash: survey.tx_hash,
  index: survey.survey_index,
  roles: survey.eligible_roles ?? [],
  ...mapChoices(0, ['Yes', 'No', 'Abstain']),
});

/** The oldest usable platform survey of one kind, and whether any of that kind landed. */
function platformSurvey(
  owned: GatewaySurvey[],
  extension: boolean,
  expiry: number,
) {
  const kind = owned
    .filter((s) => extensionOnly(s.eligible_roles) === extension)
    .sort((a, b) => a.slot - b.slot || a.tx_hash.localeCompare(b.tx_hash));
  const found = kind.find((s) => usable(s, expiry));
  return {
    published: kind.length > 0,
    candidate: found ? platformCandidate(found) : null,
  };
}

/**
 * Actions open for voting at `epoch`, from the gateway, oldest submission
 * first, with the surveys the chain attaches to each.
 */
export async function activeActions(
  { surveys, owner }: SurveySource,
  gateway: GatewayActions,
  epoch: number,
  ref?: string,
  { listedActions }: { listedActions?: readonly GatewayAction[] } = {},
): Promise<Action[]> {
  const listed =
    listedActions ??
    (ref
      ? [(await gateway.findWithPoint(ref))?.action ?? null]
      : await gateway.openActions());
  const open = listed
    .filter((a): a is GatewayAction => a !== null && isOpen(a, epoch))
    .sort(
      (a, b) =>
        submittedTime(a) - submittedTime(b) ||
        a.tx_hash.localeCompare(b.tx_hash) ||
        a.cert_index - b.cert_index,
    );
  if (!open.length) return [];
  const refs = open.map(actionRef);
  const [links, own] = await Promise.all([
    surveys.linked(refs),
    owner ? surveys.owned(owner).then((r) => r.rows) : [],
  ]);
  const linkedRefs = open.map((a, i) => {
    const valid = (links.get(refs[i]) ?? []).filter((s) =>
      s.linked_actions.some(
        (l) => l.valid && l.tx_hash === a.tx_hash && l.index === a.cert_index,
      ),
    );
    return valid.length === 1 ? valid[0] : null;
  });
  const details = await surveys.details(
    linkedRefs.flatMap((s) =>
      s ? [{ txHash: s.tx_hash, index: s.survey_index }] : [],
    ),
  );
  const now = Date.now();
  return Promise.all(
    open.map(async (a, i) => {
      const expiry = a.expiration;
      const link = linkedRefs[i];
      const linkedDetail = link
        ? details.get(surveyKey(link.tx_hash, link.survey_index))
        : undefined;
      const linked = linkedDetail
        ? await candidateFor(surveys, linkedDetail, expiry)
        : null;
      const hashes = presentationHashes(refs[i]);
      const mine = own.filter(
        (s) =>
          s.content_anchor !== null &&
          hashes.includes(s.content_anchor.hash) &&
          s.end_epoch === expiry,
      );
      const main = platformSurvey(mine, false, expiry);
      const extension = platformSurvey(mine, true, expiry);
      return {
        id: a.id,
        ref: refs[i],
        expiry,
        grace_open: graceOpen(a, now),
        anchor_pending: linked === 'pending',
        linked: linked === 'pending' ? null : linked,
        platform: main.candidate,
        extension: extension.candidate,
        published: main.published,
        extension_published: extension.published,
      };
    }),
  );
}

export function assignments(actions: Action[]) {
  return actions.map((a) => {
    const platform = a.platform && {
      ...a.platform,
      roles: a.platform.roles.length ? a.platform.roles : [DREP, STAKEHOLDER],
    };
    const offline = (role: number) =>
      a.extension?.roles.includes(role) ? a.extension : platform;
    return {
      ...choose(a.linked, platform),
      spo: chooseRole(STAKE_POOL, a.linked, offline(STAKE_POOL)),
      committee: chooseRole(
        COMMITTEE_MEMBER,
        a.linked,
        offline(COMMITTEE_MEMBER),
      ),
    };
  });
}
