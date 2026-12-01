import { GovtoolSessionService } from '../auth/govtool-session.service';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { Server } from 'node:http';
import { HttpService } from '@nestjs/axios';
import { INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { of, throwError } from 'rxjs';
import request from 'supertest';
import { ActionsProposalsController } from './actions-proposals.controller';
import { ActionsProposalsService } from './actions-proposals.service';
import { SESSION_COOKIE } from 'src/auth/session-cookie';
import { JwtStrategy } from 'src/auth/strategies/jwt.strategy';
import { configureInteractionBodies } from 'src/interactions/interaction-bodies';

const routes = [
  {
    route: '/actions-proposals/5/comments',
    resource: 'comments',
    payload: { data: { bd_proposal_id: '5', comment_text: 'test-comment' } },
  },
  {
    route: '/actions-proposals/poll/votes',
    resource: 'bd-poll-votes',
    payload: { data: { bd_poll_id: '7', vote_result: true } },
  },
];
const authorization = 'Bearer server-credential';
const upstreamUrl = 'https://govtool.example';
const secret = 'proposal-relay-test-secret';
const signature = { id: 1, stakeKey: 'stake1test' };

function makeSession({
  exp = Math.floor(Date.now() / 1000) + 600,
  signingKey = secret,
}: { exp?: number; signingKey?: string } = {}) {
  return new JwtService({ secret: signingKey }).sign({
    sub: signature.id,
    stakeKey: signature.stakeKey,
    loginMethod: 'hot_wallet',
    exp,
  });
}
const failureStatuses = [
  [400, 400],
  [401, 401],
  [403, 403],
  [500, 502],
  [undefined, 503],
] as const;

describe.each(routes)(
  'GovTool write for POST $route',
  ({ route, resource, payload }: (typeof routes)[number]) => {
    let app: INestApplication<Server>;
    const post = vi.fn();

    beforeAll(async () => {
      const module = await Test.createTestingModule({
        controllers: [ActionsProposalsController],
        providers: [
          {
            provide: GovtoolSessionService,
            useValue: {
              resolve: async () => ({
                ownedDrepId: 'drep-test',
                govTool: { accessToken: 'server-credential' },
              }),
            },
          },
          ActionsProposalsService,
          JwtStrategy,
          { provide: HttpService, useValue: { post } },
          {
            provide: ConfigService,
            useValue: new ConfigService({
              JWT_SECRET: secret,
              PDF_BASE_URL: upstreamUrl,
            }),
          },
          {
            provide: getDataSourceToken(),
            useValue: {
              getRepository: () => ({
                findOne: () => Promise.resolve(signature),
              }),
            },
          },
        ],
      }).compile();
      app = module.createNestApplication({ logger: false, bodyParser: false });
      configureInteractionBodies(app);
      await app.init();
    });

    afterAll(() => app?.close());
    afterEach(() => {
      post.mockReset();
      vi.restoreAllMocks();
    });

    function send(token: string | null = makeSession()) {
      const req = request(app.getHttpServer())
        .post(route)
        .set('Authorization', authorization)
        .send(payload);
      if (token) req.set('Cookie', `${SESSION_COOKIE}=${token}`);
      return req;
    }

    it.each([
      ['missing', () => null],
      ['expired', () => makeSession({ exp: 1 })],
      ['wrongly signed', () => makeSession({ signingKey: 'other-secret' })],
    ] as const)(
      'rejects the request for a session that is %s before calling GovTool',
      async (_label: string, token: () => string | null) => {
        post.mockReturnValue(of({ data: {} }));
        await send(token()).expect(401);
        expect(post).not.toHaveBeenCalled();
      },
    );

    it('refuses a body over the 256 KB interaction ceiling before calling GovTool', async () => {
      post.mockReturnValue(of({ data: {} }));
      await request(app.getHttpServer())
        .post(route)
        .set('Cookie', `${SESSION_COOKIE}=${makeSession()}`)
        .send({ data: { ...payload.data, padding: 'x'.repeat(300_000) } })
        .expect(413);
      expect(post).not.toHaveBeenCalled();
    });

    it('relays the request and returns successful GovTool data', async () => {
      const result = { data: { id: 10 } };
      post.mockReturnValue(of({ data: result }));
      const response = await send();

      expect(response.status).toBe(201);
      expect(response.body).toEqual(result);
      expect(post).toHaveBeenCalledExactlyOnceWith(
        `${upstreamUrl}/${resource}`,
        payload,
        {
          headers: {
            'Content-Type': 'application/json',
            Authorization: authorization,
          },
        },
      );
    });

    it.each(failureStatuses)(
      'maps upstream status %s to %s without exposing request or response data',
      async (upstreamStatus: number | undefined, expectedStatus: number) => {
        const upstreamDetail = 'test-upstream-detail';
        const error = {
          config: { headers: { Authorization: authorization }, data: payload },
          message: upstreamDetail,
          ...(upstreamStatus !== undefined && {
            response: { status: upstreamStatus, data: upstreamDetail },
          }),
        };
        const consoleError = vi
          .spyOn(console, 'error')
          .mockImplementation(() => {});
        const nestError = vi
          .spyOn(Logger.prototype, 'error')
          .mockImplementation(() => {});
        post.mockReturnValue(throwError(() => error));
        const result = await send();

        const output = JSON.stringify({
          body: result.body as unknown,
          console: consoleError.mock.calls,
          logger: nestError.mock.calls,
        });
        expect(output).not.toContain('test-credential');
        expect(output).not.toContain('test-comment');
        for (const field of Object.keys(payload.data)) {
          expect(output).not.toContain(field);
        }
        expect(output).not.toContain(upstreamDetail);
        expect(result.status).toBe(expectedStatus);
      },
    );
  },
);
