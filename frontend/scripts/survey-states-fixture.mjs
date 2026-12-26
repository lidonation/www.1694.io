const hash = 'a'.repeat(64);
const path = `/surveys/${hash}`;

const listed = {
  tx_hash: hash,
  spec_version: 5,
  source: 'cip179',
  status: 'open',
  valid: true,
  eligible_roles: [0],
  end_epoch: 614,
  closes_at: 1893456000,
  submission_mode: 0,
  linked_actions: [],
};
/** The survey list, only for the public response checks. */
export const surveyListFixture = {
  data: [
    { ...listed, survey_index: 0, title: 'Where should the <budget> go?' },
    { ...listed, survey_index: 1, title: null },
  ],
  next_cursor: null,
};

// Shared by the standalone survey check and the CI production-browser archive.
export function surveyStatesFixtureResponse(pathname) {
  if (pathname === `${path}/1/presentation`)
    return { status: 200, body: { status: 'mismatch', document: null } };
  if (pathname === `${path}/5/presentation`)
    return {
      status: 200,
      body: {
        status: 'verified',
        document: {
          title: 'Verified budget survey',
          description: 'Tell us where the <next> budget should go.',
          questions: [
            { prompt: 'Should we fund audits?', options: ['Yes', 'No'] },
            { prompt: 'Which area comes first?', options: ['Tools', 'Events'] },
          ],
        },
      },
    };
  if (pathname === `${path}/5`)
    return {
      status: 200,
      body: {
        epoch: 613,
        data: {
          tx_hash: hash,
          survey_index: 5,
          spec_version: 5,
          valid: true,
          source: 'cip179',
          status: 'sealed',
          title: 'On-chain title',
          end_epoch: 614,
          closes_at: 1893456000,
          cancellation: null,
          owner: null,
          eligible_roles: [0],
          submission_mode: 1,
          drand_round: 68000000,
          drand_chain_hash: null,
          reveal_status: 'waiting',
          answers_received: 7,
          linked_actions: [],
          content_anchor: { url: 'https://survey.example/sealed', hash },
          questions: [0, 1].map((question_index) => ({
            question_index,
            type_tag: 1,
            required: true,
            prompt: null,
            option_count: 2,
            options: null,
          })),
        },
      },
    };
  if (pathname === `${path}/2`) return { status: 503, body: {} };
  if (
    pathname !== `${path}/0` &&
    pathname !== `${path}/1` &&
    pathname !== `${path}/3`
  )
    return null;
  const external = pathname.endsWith('/1');
  const answerFixture = pathname.endsWith('/3');
  return {
    status: 200,
    body: {
      epoch: 613,
      data: {
        tx_hash: hash,
        survey_index: Number(pathname.at(-1)),
        spec_version: 5,
        valid: true,
        source: 'cip179',
        status: 'open',
        title: 'Preview fixture',
        end_epoch: 614,
        closes_at: null,
        cancellation: null,
        owner: null,
        eligible_roles: [3],
        submission_mode: 0,
        linked_actions: [],
        content_anchor: external
          ? { url: 'https://survey.example/content', hash }
          : null,
        questions: answerFixture
          ? [
              {
                question_index: 0,
                type_tag: 3,
                required: true,
                prompt: 'Rank the options',
                option_count: 2,
                options: ['First', 'Second'],
                spec: { minRanked: 1, maxRanked: 2 },
              },
            ]
          : [
              {
                question_index: 0,
                type_tag: 1,
                required: true,
                prompt: external ? '' : 'Should we continue?',
                option_count: 2,
                options: external ? null : ['Yes', 'No'],
              },
            ],
      },
    },
  };
}
