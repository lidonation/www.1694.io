import { HttpException, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import { ProviderDeferred } from 'src/blockfrost/request-budget';
import { VoterOgWatch } from 'src/og-images/voter-og.watch';
import { VoterController } from './voter.controller';
import { VoterService } from './voter.service';
import {
  createValidationTestApp,
  expectValidationError,
} from '../../test/helpers/validation-test-app';

describe('voter controller', () => {
  it('reports each served voter to the share-image watch and returns it unchanged', async () => {
    const voter = { stake_address: 'stake1x', current_delegation: null };
    const service = { getVoter: vi.fn(async () => voter) };
    const watch = { served: vi.fn(() => true) };
    const controller = new VoterController(
      service as unknown as VoterService,
      watch as unknown as VoterOgWatch,
    );
    await expect(controller.getVoter('stake1x')).resolves.toBe(voter);
    expect(watch.served).toHaveBeenCalledWith(voter);
  });

  it('does not count the OG worker reading a voter to render it', async () => {
    const service = { getVoter: vi.fn(async () => ({})) };
    const watch = { served: vi.fn() };
    const controller = new VoterController(
      service as unknown as VoterService,
      watch as unknown as VoterOgWatch,
    );
    await controller.getVoter('stake1x', '1');
    expect(watch.served).not.toHaveBeenCalled();
  });

  it('reports nothing when the voter is not found', async () => {
    const service = {
      getVoter: vi.fn(async () => {
        throw new Error('not found');
      }),
    };
    const watch = { served: vi.fn() };
    const controller = new VoterController(
      service as unknown as VoterService,
      watch as unknown as VoterOgWatch,
    );
    await expect(controller.getVoter('stake1x')).rejects.toThrow();
    expect(watch.served).not.toHaveBeenCalled();
  });
});

const STAKE = 'stake1u9lj53gy6v0fx6lqvjzeuuq2fkwlr4stnsdgkf56vm6cw5qtfdmv3';
const DREP = 'drep1yg7s3wsvh4jmmv5fys6hrsnrkch8x6zfamgd8nhfvhz5r2ctdy57k';
const PREVIEW_STAKE =
  'stake_test1uqehkck0lajq8gr28t9uxnuvgcqrc6070x3k9r8048z8y5gssrtvn';

describe('GET /voters/:voterIdentity tells a bad ID, an unknown voter and an outage apart', () => {
  let app: INestApplication;
  const chain = {
    getStakeAddressInfo: vi.fn(),
    readGatewayGovernance: vi.fn(),
    getDRepInfo: vi.fn(),
    getDRepMetadata: vi.fn(),
  };
  const get = (id: string) => request(app.getHttpServer()).get(`/voters/${id}`);
  const gatewayFails = (error: unknown) => {
    chain.getStakeAddressInfo.mockRejectedValue(error);
    chain.getDRepInfo.mockRejectedValue(error);
  };

  beforeAll(async () => {
    vi.stubEnv('CARDANO_NETWORK', 'mainnet');
    app = await createValidationTestApp(VoterController, [
      {
        provide: VoterService,
        useValue: new VoterService(
          {} as never,
          chain as never,
          {} as never,
          { names: () => Promise.resolve(new Map()) } as never,
          {} as never,
        ),
      },
      { provide: VoterOgWatch, useValue: { served: vi.fn() } },
    ]);
    chain.readGatewayGovernance.mockRejectedValue(
      new GatewayGovernanceUnavailable('stake', 404),
    );
    chain.getDRepMetadata.mockRejectedValue(new Error('no metadata'));
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await app.close();
  });

  it.each([
    ['no known form', 'x'],
    ['a mistyped stake address', STAKE.replace('fdmv3', 'fdmv4')],
    ['a mistyped DRep ID', DREP.replace('dy57k', 'dy57q')],
    ['a cut stake address', 'stake1x'],
    ['a stake address of another network', PREVIEW_STAKE],
    [
      'a payment address',
      'addr1qxjse3259dvhgpy7ry67mhnqgj852mug53t3h6kd49ynf2tjk0ttnqn6f3dhx8uuerep0e0af75gkr5vtrfp25f6cxwq6r4gvz',
    ],
    [
      'an ID that only contains "stake"',
      'mistake1u9lj53gy6v0fx6lqvjzeuuq2fkwlr4stnsdgkf56vm6cw5qtfdmv3',
    ],
  ])('%s is 400 and never reaches the gateway', async (_name, id) => {
    vi.clearAllMocks();
    const { body } = await get(id).expect(400);
    expectValidationError(body, 'param', 'voterIdentity');
    expect(chain.getStakeAddressInfo).not.toHaveBeenCalled();
    expect(chain.getDRepInfo).not.toHaveBeenCalled();
  });

  it.each([STAKE, DREP])('an unknown %s is 404', async (id) => {
    gatewayFails(new HttpException('Cardano record not found', 404));
    await get(id).expect(404);
  });

  it.each([
    ['gone', new Error('offline')],
    ['throttled', new ProviderDeferred('scope', 'throttle', 0, 429)],
  ])('a gateway that is %s is 503', async (_name, error) => {
    gatewayFails(error);
    await get(STAKE).expect(503);
    await get(DREP).expect(503);
  });

  it('reads a DRep, and a stake address in either form', async () => {
    chain.getDRepInfo.mockResolvedValue({ drep_id: DREP, amount: '2000000' });
    chain.getStakeAddressInfo.mockResolvedValue({
      drep_id: null,
      controlled_amount: '0',
    });
    expect((await get(DREP).expect(200)).body).toMatchObject({
      drep_id: DREP,
      total_stake: 2,
    });
    await get('drep_always_abstain').expect(200);
    for (const id of [
      STAKE,
      'e17f2a4504d31e936be064859e700a4d9df1d60b9c1a8b269a66f58750',
    ])
      expect((await get(id).expect(200)).body).toMatchObject({
        stake_address: STAKE,
      });
  });

  it('takes only stake_test addresses on Preview', async () => {
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    chain.getStakeAddressInfo.mockResolvedValue({ drep_id: null });
    await get(PREVIEW_STAKE).expect(200);
    await get(STAKE).expect(400);
    vi.stubEnv('CARDANO_NETWORK', 'mainnet');
  });
});
