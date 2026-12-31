import { longDate, type Writes } from './reviewCopy';
import {
  tieActionTitle,
  type ReviewActionTie,
  type ReviewTie,
  type ReviewWorkRequest,
} from '@/services/requests/actionTies';

export type TieChoice = 'tie' | 'refuse';
type TieCopy = {
  /** What the request is about, in the queue. */
  subject: string;
  /** The page's heading, before the entity's name. */
  heading: string;
  approve: { label: string; description: string; state: string };
  approved: { title: string; body: string };
  refused: { title: string; body: string };
  undecided: string;
};

function workCopy({ kind, work, award, entity }: ReviewWorkRequest): TieCopy {
  const refused = {
    title: 'Request refused',
    body: 'Nothing was published. The manager is told your reason.',
  };
  const undecided =
    'Approve the request or refuse it before you save. Nothing was sent.';
  if (kind === 'report_link')
    return {
      subject: `Wrong link: ${work.title} and ${award?.title}`,
      heading: 'Report a wrong link',
      approve: {
        label: 'Remove the link',
        description: `${work.title} stays on the Body of work of ${entity.name}, without this award. A later import does not bring the link back.`,
        state: 'Link removed',
      },
      approved: {
        title: 'Link removed',
        body: `${work.title} is no longer linked to the award, and the Record shows the change. The manager was told.`,
      },
      refused,
      undecided,
    };
  return {
    subject: award ? `${work.title} for ${award.title}` : work.title,
    heading: 'Suggest work',
    approve: {
      label: `Add it to the Body of work of ${entity.name}`,
      description: award
        ? 'It shows there with a confirmed link to the award, checked by you today.'
        : 'It shows there without an award.',
      state: 'Added',
    },
    approved: {
      title: 'Work added',
      body: `${entity.name} lists ${work.title} now, and the Record shows the change. The manager was told.`,
    },
    refused,
    undecided,
  };
}

/** What the review screen says about a request. */
export function tieCopy(item: ReviewTie): TieCopy {
  if (item.kind !== 'action') return workCopy(item);
  const { name } = item.entity;
  return {
    subject: tieActionTitle(item.action),
    heading: 'Tie an action',
    approve: {
      label: `Tie the action to ${name}`,
      description:
        'It is listed on the profile, and the action page names the entity.',
      state: 'Tied',
    },
    approved: {
      title: 'Action tied',
      body: `${name} lists the action now, its page names ${name}, and the Record shows the tie. The manager was told.`,
    },
    refused: {
      title: 'Action refused',
      body: 'Nothing was published. The manager is told your reason.',
    },
    undecided: 'Tie the action or refuse it before you save. Nothing was sent.',
  };
}

function actionWrites(
  item: ReviewActionTie,
  decision: TieChoice,
  reason: string,
  on: Date,
): Writes {
  const title = tieActionTitle(item.action);
  return decision === 'tie'
    ? {
        record: [
          `${longDate(on)} · Governance action "${title}" tied to this entity · By Lido Nation`,
        ],
        recordNote:
          'The action page then reads “Tied to this action by a person at Lido Nation”.',
        told: [
          {
            who: 'The manager is told',
            words: `The action "${title}" is now listed on your profile.`,
          },
        ],
      }
    : refusal(
        `We did not tie "${title}" to your profile. The reason, in the reviewer's words: "${reason.trim()}".`,
      );
}

const refusal = (words: string): Writes => ({
  record: [],
  recordNote: 'Nothing. A refusal is never public.',
  told: [{ who: 'The manager is told', words }],
});

function workWrites(
  { kind, work: { title }, award }: ReviewWorkRequest,
  decision: TieChoice,
  reason: string,
  on: Date,
): Writes {
  if (decision === 'refuse')
    return refusal(
      `We checked your request about "${title}" and changed nothing in your Body of work. The reason, in the reviewer's words: "${reason.trim()}".`,
    );
  let change = `${title} added to the Body of work`;
  let words = `Your suggestion "${title}" was approved. It is now on record in your Body of work.`;
  if (award) change = `${title} linked to the award "${award.title}"`;
  if (kind === 'report_link') {
    change = `${title} no longer linked to the award "${award?.title}"`;
    words = `You reported a wrong link. "${title}" is no longer linked to "${award?.title}" in your Body of work.`;
  }
  return {
    record: [`${longDate(on)} · ${change} · By Lido Nation`],
    recordNote: 'Your name is not shown.',
    told: [{ who: 'The manager is told', words }],
  };
}

export const tieWrites = (
  item: ReviewTie,
  decision: TieChoice,
  reason: string,
  on: Date,
): Writes =>
  item.kind === 'action'
    ? actionWrites(item, decision, reason, on)
    : workWrites(item, decision, reason, on);
