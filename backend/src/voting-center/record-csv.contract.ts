import type { Choice } from './drep-queue.contract';

export type ExportFile =
  | { kind: 'answers' }
  | { kind: 'votes'; drep: string }
  | {
      kind: 'survey' | 'surveyResponses' | 'surveyTally';
      tx: string;
      index: number;
    };

// Only pass the verified anchor and moderation decision, never note content.
export type ExportNote =
  | { kind: 'none' }
  | { kind: 'public' | 'drep_only'; hidden: boolean; uri: string | null };

type ExclusionReason =
  | 'replaced'
  | 'no_proof'
  | 'role_not_held'
  | 'role_lost_at_end'
  | 'role_not_allowed'
  | 'invalid_answer'
  | 'after_end'
  | 'survey_cancelled'
  | 'sealed_not_revealed'
  | 'self_reference'
  | 'survey_invalid'
  | 'survey_not_found';

type ResponseDecision = { latest: boolean } & (
  | { counted: true; excluded_reason: null }
  | { counted: false; excluded_reason: ExclusionReason }
);

interface Action {
  action_id: string;
  action_title: string | null;
  action_type: string | null;
}

export interface CsvRows {
  answers: Action &
    ResponseDecision & {
      survey: string;
      survey_source: 'linked' | 'pinned' | '1694io';
      answer: Choice | null;
      answered_at: Date;
      answered_epoch: number;
      response_tx: string;
      drep_id_when_answered: string | null;
      note: ExportNote;
    };
  votes: Action & {
    drep_id: string;
    drep_name: string | null;
    vote: Choice;
    voted_at: Date;
    voted_epoch: number;
    vote_tx: string;
    latest: boolean;
    rationale_uri: string | null;
    rationale_hash: string | null;
    rationale_checked: 'matched' | 'mismatch' | 'not_fetched' | 'none';
    your_answer: Choice | null;
    match: 'matched' | 'did_not_match' | null;
  };
  survey: ResponseDecision & {
    survey: string;
    action_id: string | null;
    response_tx: string;
    position: number;
    slot: bigint;
    time: Date;
    epoch: number;
    role: 'drep' | 'spo' | 'cc' | 'stakeholder' | null;
    credential: string;
    credential_type: 'key' | 'script';
    proof: 'required_signer' | 'vote' | null;
    answer: string | null;
    stake_lovelace: bigint | null;
    stake_epoch: number | null;
    delegated_to: string | null;
    note: ExportNote;
  };
}
