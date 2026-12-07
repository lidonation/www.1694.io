import {
  DREP,
  STAKEHOLDER,
  type SurveyAssignment,
} from './action-surveys.contract';

type Mapping = Pick<SurveyAssignment, 'question' | 'options'>;
export type Candidate = Omit<SurveyAssignment, 'source'> & { roles: number[] };
export type Assignments = {
  drep: SurveyAssignment | null;
  stakeholder: SurveyAssignment | null;
};
export function mapChoices(question: number, labels: unknown): Mapping | null {
  if (
    !Array.isArray(labels) ||
    labels.length !== 3 ||
    !labels.every((label): label is string => typeof label === 'string')
  )
    return null;
  const canonical = labels.map((label) => label.trim().toLowerCase());
  const options = {
    yes: canonical.indexOf('yes'),
    no: canonical.indexOf('no'),
    abstain: canonical.indexOf('abstain'),
  };
  return Object.values(options).includes(-1) ? null : { question, options };
}

export function choose(
  linked: Candidate | null,
  pinned: Candidate | null,
  platform: Candidate | null,
): Assignments {
  const assignment = (
    candidate: Candidate,
    source: SurveyAssignment['source'],
  ): SurveyAssignment => ({
    txHash: candidate.txHash,
    index: candidate.index,
    question: candidate.question,
    options: candidate.options,
    source,
  });
  if (linked?.roles.includes(STAKEHOLDER)) {
    const survey = assignment(linked, 'linked');
    return {
      stakeholder: survey,
      drep: linked.roles.includes(DREP) ? survey : null,
    };
  }
  if (linked?.roles.includes(DREP))
    return {
      drep: assignment(linked, 'linked'),
      stakeholder: platform ? assignment(platform, 'platform') : null,
    };
  const selected = pinned ?? platform;
  const survey = selected
    ? assignment(selected, pinned ? 'pinned' : 'platform')
    : null;
  return {
    stakeholder: survey,
    drep: selected?.roles.includes(DREP) ? survey : null,
  };
}
