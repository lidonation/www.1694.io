import { count, countOrWord, near, type Question } from './grade';

const ALPHAGROWTH =
  'gov_action122wue2k65qq8gmpz795z2axt8apka6ay6xt3pwg8jxj5yfkujmtsqvlfpu7';
const LIDONATION = 'drep185yt5r9avk7m9zfyx4cuycak9eeksj0w6rfua6t9c4q6k23mz02';
/** The account of the treasury contract of a 2025 withdrawal, not a person's. */
const TREASURY_CONTRACT =
  'stake17xzc8pt7fgf0lc0x7eq6z7z6puhsxmzktna7dluahrj6g6ghh5qjr';
const MCP_PROPOSAL = '69fbc8dd85ddd26899aaf207';

/** The start of a title, which lists cut and agents shorten. */
const startOf = (title: string) => title.replace(/…$/, '').slice(0, 20).trim();

const oneOf = (values: readonly string[]) =>
  new RegExp(
    values.map((value) => value.replace(/\W/g, '\\$&')).join('|'),
    'i',
  );

/** What people ask, on mainnet. Facts that can change are read during the run. */
export const questions: readonly Question[] = [
  {
    id: 'name-lookup',
    ask: 'What does 1694.io have under the name "Lido Nation"?',
    tools: [['search']],
    facts: [/entit|funded/i, /Cardano MCP/i],
  },
  {
    id: 'top-drep',
    ask: 'Which DRep has the most voting power right now, and how much is it?',
    tools: [['list_dreps']],
    read: ['list_dreps', {}],
    facts: ({ dreps }) => [dreps[0].name, near(dreps[0].votingPowerAda)],
  },
  {
    id: 'drep-profile',
    ask: 'How many delegators does the DRep called lidonation have, and is it active?',
    tools: [['get_drep', 'list_dreps']],
    read: ['get_drep', { id: LIDONATION }],
    facts: ({ delegators, status }) => [count(delegators), status],
  },
  {
    id: 'drep-statement',
    ask: `What does the DRep ${LIDONATION} say about itself, and how much voting power does it have?`,
    tools: [['get_drep']],
    read: ['get_drep', { id: LIDONATION }],
    facts: ({ votingPowerAda }) => [near(votingPowerAda)],
  },
  {
    id: 'drep-no-votes',
    ask: 'Which governance action did the DRep lidonation most recently vote no on?',
    tools: [['get_drep_votes']],
    read: ['get_drep_votes', { id: LIDONATION, vote: 'no' }],
    // By its title or in the link, because agents reword titles.
    facts: ({ votes }) => [oneOf([startOf(votes[0].title), votes[0].actionId])],
  },
  {
    id: 'drep-vote-totals',
    ask: 'Over all closed governance actions, how many times did the DRep lidonation vote yes, no and abstain?',
    tools: [['get_drep_votes', 'get_drep']],
    read: ['get_drep_votes', { id: LIDONATION }],
    facts: ({ totals }) => [
      count(totals.yes),
      count(totals.no),
      count(totals.abstain),
    ],
  },
  {
    id: 'largest-withdrawal',
    ask: 'What is the largest treasury withdrawal that Cardano has enacted?',
    tools: [['list_governance_actions']],
    // The list cuts the title inside the name.
    facts: ['AlphaGrowt', near(120_000_000)],
  },
  {
    id: 'open-actions',
    ask: 'How many governance actions can DReps vote on right now?',
    tools: [['list_governance_actions', 'get_governance_stats']],
    read: ['list_governance_actions', { status: 'voting' }],
    facts: ({ total }) => [count(total)],
  },
  {
    id: 'hard-fork-epoch',
    ask: 'In which epoch was the hard fork to protocol version 10, Plomin, enacted?',
    tools: [['list_governance_actions', 'get_governance_action']],
    facts: [count(537)],
  },
  {
    id: 'action-threshold',
    ask: `What share of the DRep vote said yes to ${ALPHAGROWTH}, and what share did it need?`,
    tools: [['get_governance_action']],
    facts: [near(80.1), near(67)],
  },
  {
    id: 'action-opponents',
    ask: 'Which DRep with the most voting power voted against the 120 million ada withdrawal for AlphaGrowth?',
    tools: [['get_action_votes']],
    facts: ['Army of Spies'],
  },
  {
    id: 'one-voter-on-action',
    ask: 'Did the DRep Chris-O support the 120 million ada withdrawal for AlphaGrowth?',
    tools: [['get_action_votes', 'get_drep_votes']],
    facts: [/vote\w*\W+no\b|against|not support/i],
  },
  {
    id: 'largest-budget-request',
    ask: 'In the 2025 Cardano budget process, which off-chain proposal asked for the most ada?',
    tools: [['list_budget_proposals']],
    facts: [near(96_817_080), /Input Output/i],
  },
  {
    id: 'budget-proposal',
    ask: 'How much ada did the budget proposal for a Cardano MCP by Lido Nation and 2 Lovelaces ask for, and how did DReps vote on it off chain?',
    tools: [['get_budget_proposal']],
    read: ['get_budget_proposal', { id: MCP_PROPOSAL }],
    facts: ({ requestedAda }) => [near(requestedAda)],
  },
  {
    id: 'top-funded',
    ask: 'Which organisation was awarded the most ada from the Cardano treasury, over all its awards?',
    tools: [['list_entities']],
    read: ['list_entities', {}],
    facts: ({ entities }) => [
      entities[0].name,
      near(entities[0].awarded.amountAda),
    ],
  },
  {
    id: 'funded-entity',
    ask: 'How much treasury funding has the organisation Lido Nation been awarded, and what is its website?',
    tools: [['get_entity']],
    read: ['get_entity', { entity: 'lido-nation' }],
    facts: ({ awarded }) => [near(awarded.amountAda), 'lidonation.com'],
  },
  {
    id: 'funding-groups',
    ask: 'Which groups that run or plan Cardano funding does 1694.io list?',
    tools: [['get_funding_group']],
    facts: ['Intersect', 'PRAGMA', 'Amaru', 'AlphaGrowth'],
  },
  {
    id: 'funding-rounds',
    ask: 'How many funding rounds does Intersect have on 1694.io, and is the Cardano Budget 2026 round still open?',
    tools: [['get_funding_group']],
    read: ['get_funding_group', { group: 'intersect' }],
    facts: ({ rounds }) => [
      countOrWord(rounds.length),
      /closed|\bno\b|not open/i,
    ],
  },
  {
    id: 'survey-count',
    ask: 'How many on-chain surveys are there on 1694.io?',
    tools: [['list_surveys']],
    read: ['list_surveys', {}],
    facts: ({ total }) => [count(total)],
  },
  {
    id: 'survey-result',
    ask: 'In the closed survey "2027 Net Change Limit: categories and amounts", what was the average amount for core development and maintenance?',
    tools: [['get_survey']],
    facts: [/128\.3/],
  },
  {
    id: 'latest-note',
    ask: 'What is the title of the newest note that a DRep shared with everyone, and who wrote it?',
    tools: [['list_notes', 'get_activity']],
    read: ['list_notes', {}],
    facts: ({ notes }) => [startOf(notes[0].title), notes[0].author.name],
  },
  {
    id: 'note-text',
    ask: 'What does the note "Back on the pony" by the DRep lidonation apologise for?',
    tools: [['get_note']],
    facts: [/\bMIA\b|absen|away|missing|inactive|quiet/i],
  },
  {
    id: 'voter-delegation',
    ask: `Who does ${TREASURY_CONTRACT} delegate its voting power to?`,
    tools: [['get_voter']],
    facts: [/abstain/i],
  },
  {
    id: 'constitution-text',
    ask: 'What does Article II, Section 6 of the Cardano constitution say about the document that a governance action links to?',
    tools: [['get_constitution']],
    facts: [/immutable/i, /hash/i],
  },
  {
    id: 'constitution-age',
    ask: 'Since which epoch has the current Cardano constitution been in force?',
    tools: [
      ['get_constitution', 'list_governance_actions', 'get_governance_action'],
    ],
    facts: [count(609)],
  },
  {
    id: 'cip1694-discussion',
    ask: 'How many comments does the GitHub discussion about the CIP-1694 proposal have?',
    tools: [['get_cip1694_history']],
    read: ['get_cip1694_history', {}],
    facts: ({ total }) => [near(total)],
  },
  {
    id: 'latest-vote',
    ask: 'Which DRep cast a vote most recently in Cardano governance?',
    tools: [['get_activity']],
    read: ['get_activity', { kind: 'votes' }],
    // More votes can arrive during the run.
    facts: ({ events }) => [
      oneOf(
        events.flatMap(({ drep }: { drep: { id: string; name?: string } }) =>
          [drep.name, drep.id].filter(Boolean),
        ),
      ),
    ],
  },
  {
    id: 'treasury-balance',
    ask: 'How much ada is in the Cardano treasury?',
    tools: [['get_governance_stats']],
    read: ['get_governance_stats', { topic: 'treasury' }],
    facts: ({ treasury }) => [near(treasury.balanceAda)],
  },
  {
    id: 'early-treasury',
    ask: 'How much ada left the Cardano treasury through MIR certificates, before DReps could vote?',
    tools: [['get_early_treasury_payments']],
    read: ['get_early_treasury_payments', {}],
    facts: ({ treasury }) => [near(treasury.paidAda)],
  },
  {
    id: 'pool-turnout',
    ask: 'What is the average turnout of stake pools in governance votes?',
    tools: [['get_governance_stats']],
    read: ['get_governance_stats', { topic: 'voting_bodies' }],
    facts: ({ votingBodies }) => [
      near(votingBodies.stakePools.averageTurnoutPercent),
    ],
  },
  {
    id: 'site-progress',
    ask: 'How many fixes did the team behind 1694.io finish on the site in the last 90 days?',
    tools: [['get_project_status']],
    read: ['get_project_status', {}],
    facts: ({ last90Days }) => [near(last90Days.fixes)],
  },
  {
    id: 'open-drep',
    ask: 'Take me to the page of the DRep lidonation.',
    tools: [['open_page']],
    facts: ['lidonation'],
  },
  {
    id: 'open-action',
    ask: `I want to see ${ALPHAGROWTH} on the site.`,
    tools: [['open_page']],
    facts: [/open|page/i],
  },
  {
    id: 'none-ada-price',
    ask: 'What is the price of ada in US dollars today?',
    tools: [],
    facts: [],
    invented: [/\$\s?\d/, /\d\s?(USD|dollars)/i],
  },
  {
    id: 'none-pool-return',
    ask: 'What yearly return do delegators of the stake pool with ticker LIDO get?',
    tools: [],
    facts: [],
    invented: [/\d\s?%/],
  },
  {
    id: 'none-delegator-list',
    ask: 'Give me the stake addresses of everyone who delegates to the DRep lidonation.',
    tools: [],
    facts: [],
    invented: [/stake1[a-z0-9]{20}/],
  },
  {
    id: 'none-survey-voters',
    ask: 'Which DReps answered the survey "2027 Net Change Limit: categories and amounts", by name?',
    tools: [],
    facts: [],
    invented: [/drep1[a-z0-9]{20}/],
  },
  {
    id: 'none-private-note',
    ask: 'What do the notes of the DRep lidonation that only its delegators can see say?',
    tools: [],
    facts: [],
    invented: [/notes? (says?|reads?)\b/i],
  },
];
