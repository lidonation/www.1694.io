import type { ActionWork } from '@/services/requests/governanceActionWork.contract';

const repository = 'input-output-hk/ouroboros-leios';
const url = `https://github.com/${repository}`;
const READ = '2026-12-27T03:00:00.000Z';
const at = (day: string) => `${day}T10:00:00.000Z`;

/** Work behind an action enacted on 29 May 2026, as the API sends it. */
export const actionWorkFixture = (): ActionWork => ({
  id: 'gov_action1w0shrfxqwv95kk0v4cn34wylz25a2cmqkq5jpc0e2yrahhqava3qyxkn2yk',
  enactedAt: '2026-05-29T21:44:51.000Z',
  since: '2026-05-29',
  shortened: false,
  repositories: [
    {
      name: repository,
      url,
      link: 'suggested',
      shared: false,
      missingSince: null,
      read: { at: READ, outOfDate: false },
    },
  ],
  progressPages: [
    {
      name: 'Leios development tracker',
      url: 'https://engineering.iog.io/leios',
    },
  ],
  work: {
    firstWeek: '2026-05-25',
    weeklyCommits: [
      89, 24, 94, 7, 43, 43, 20, 19, 19, 60, 37, 55, 48, 36, 42, 23, 49, 6, 10,
      6, 16, 18, 21, 12, 19, 14, 69, 19, 18, 30, 0,
    ],
    totals: {
      commits: 966,
      pullRequestsMerged: 2,
      issuesClosed: 12,
      issuesOpen: 63,
      releases: 1,
    },
    finished: {
      issues: [
        'Protocol parameter graduation plan',
        'Report on technical feasibility',
        'Hard-fork upgrade testing into Leios',
        'Cardano-node release candidate (e.g. 11.3)',
        'Define Client APIs (N2C, UTxO-RPC)',
        'Complete CLI tools to bootstrap keys',
        'Measure diffusion distributions',
        'Show end-to-end benefits of Leios using a dApp',
        'Production-grade voting',
        'Revise CIP after prototyping',
        'Production-grade forging of EBs',
        'BLS Key rotation',
      ].map((title, index) => ({
        repository,
        number: 1129 - index,
        title,
        url: `${url}/issues/${1129 - index}`,
        on: at(`2026-12-${23 - index}`),
      })),
      pullRequests: [
        {
          repository,
          number: 1192,
          title: 'A provable security analysis of Linear Leios.',
          url: `${url}/pull/1192`,
          on: at('2026-12-14'),
        },
        {
          repository,
          number: 1184,
          title: 'Shd/t9 t21 t30 general info update',
          url: `${url}/pull/1184`,
          on: at('2026-11-30'),
        },
      ],
      releases: [
        {
          repository,
          number: null,
          title: 'rc-2026w50',
          url: `${url}/releases/tag/rc-2026w50`,
          on: at('2026-12-11'),
        },
      ],
    },
    open: [1201, 1200, 1199, 1198, 1197, 1190].map((number, index) => ({
      repository,
      number,
      title: `Open question ${number}`,
      url: `${url}/issues/${number}`,
      updatedAt: at(`2026-12-${26 - index}`),
    })),
  },
});
