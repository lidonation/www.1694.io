const hash = 'a'.repeat(64);
const path = `/surveys/${hash}`;

// Shared by the standalone survey check and the CI production-browser archive.
export function surveyStatesFixtureResponse(pathname) {
  if (pathname === `${path}/1/presentation`)
    return { status: 200, body: { status: 'mismatch', document: null } };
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
