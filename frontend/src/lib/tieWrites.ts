import { longDate, type Writes } from './reviewCopy';
import type { ReviewTie } from '@/services/requests/actionTies';
export function tieWrites(
  item: ReviewTie,
  decision: 'tie' | 'refuse',
  reason: string,
  on: Date,
): Writes {
  const title = item.action.title?.trim() || item.action.id;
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
    : {
        record: [],
        recordNote: 'Nothing. A refusal is never public.',
        told: [
          {
            who: 'The manager is told',
            words: `We did not tie "${title}" to your profile. The reason, in the reviewer's words: "${reason.trim()}".`,
          },
        ],
      };
}
