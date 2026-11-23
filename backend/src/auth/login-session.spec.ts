import * as Cardano from '@emurgo/cardano-serialization-lib-nodejs';
import * as cbor from 'cbor';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { LoginMethod, UnifiedLoginDto } from './auth.dto';
import { SignatureRepository } from 'src/repository/voltaire/signature.repository';
import { DRepRepository } from 'src/repository/voltaire/dRep.repository';
import { OAuthRepository } from 'src/repository/voltaire/oAuth.repository';
import { GovtoolsOAuthProvider } from './providers/govtools-oauth.provider';
import { QueueService } from 'src/queue/queue.service';

const key = (seed: number) =>
  Cardano.PrivateKey.from_normal_bytes(Buffer.alloc(32, seed));
const reward = (seed: number) =>
  Cardano.RewardAddress.new(
    0,
    Cardano.Credential.from_keyhash(key(seed).to_public().hash()),
  ).to_address();
function signedLogin(seed = 1, address = reward(seed)): UnifiedLoginDto {
  const privateKey = key(seed);
  const protectedHeader = cbor.encode(
    new Map<unknown, unknown>([
      [1, -8],
      ['address', address.to_bytes()],
    ]),
  );
  const payload = Buffer.from('Please verify your identity');
  const signature = privateKey.sign(
    cbor.encode(['Signature1', protectedHeader, Buffer.alloc(0), payload]),
  );
  return {
    stakeKey: reward(seed).to_bech32(),
    method: LoginMethod.LOGIN_FILE,
    address: address.to_bech32(),
    signatureKey: cbor
      .encode(
        new Map([
          [1, 1],
          [3, -8],
          [-1, 6],
          [-2, Buffer.from(privateKey.to_public().as_bytes())],
        ] as [number, unknown][]),
      )
      .toString('hex'),
    signature: cbor
      .encode([
        protectedHeader,
        new Map(),
        payload,
        Buffer.from(signature.to_bytes()),
      ])
      .toString('hex'),
  };
}

describe('Session stake ownership', () => {
  const jwt = new JwtService({ secret: 'local-test-secret' });
  const signatures = {
    findByStakeKeyAndSignatureKey: jest.fn(async () => null),
  };
  const claim = {
    checkDRepClaimStatus: jest.fn(async () => ({
      id: 1,
      signatures: [{ drep_bech32: 'drep', voterId: 'voter' }],
    })),
  };
  const service = new AuthService(
    jwt,
    signatures as unknown as SignatureRepository,
    claim as unknown as DRepRepository,
    {} as OAuthRepository,
    {} as GovtoolsOAuthProvider,
    {} as QueueService,
  );
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(['stake address', 'address omitted', 'base address'])(
    'issues a session for a verified stake key: %s',
    async (form) => {
      const base = Cardano.BaseAddress.new(
        0,
        Cardano.Credential.from_keyhash(key(2).to_public().hash()),
        Cardano.Credential.from_keyhash(key(1).to_public().hash()),
      ).to_address();
      const login = signedLogin(1, form === 'base address' ? base : reward(1));
      if (form === 'address omitted') delete login.address;
      const response = await service.unifiedLogin(login);
      expect(jwt.verify(response.access_token)).toMatchObject({
        stakeKey: reward(1).to_bech32(),
        sessionVersion: 1,
      });
    },
  );
  it('rejects a valid signature paired with a different stake key before issuing a token', async () => {
    const sign = jest.spyOn(jwt, 'signAsync');
    await expect(
      service.unifiedLogin({
        ...signedLogin(),
        stakeKey: reward(2).to_bech32(),
      }),
    ).rejects.toMatchObject({ status: 401 });
    expect(sign).not.toHaveBeenCalled();
    expect(signatures.findByStakeKeyAndSignatureKey).not.toHaveBeenCalled();
  });
  it('rejects a payment-key signature over a base address containing another stake key', async () => {
    const base = Cardano.BaseAddress.new(
      0,
      Cardano.Credential.from_keyhash(key(1).to_public().hash()),
      Cardano.Credential.from_keyhash(key(2).to_public().hash()),
    ).to_address();
    await expect(
      service.unifiedLogin({
        ...signedLogin(1, base),
        stakeKey: reward(2).to_bech32(),
      }),
    ).rejects.toMatchObject({ status: 401 });
  });
  it('rejects enterprise addresses, malformed addresses, wrong keys and bad signatures', async () => {
    const enterprise = Cardano.EnterpriseAddress.new(
      0,
      Cardano.Credential.from_keyhash(key(1).to_public().hash()),
    ).to_address();
    const invalid = [
      signedLogin(1, enterprise),
      { ...signedLogin(), address: 'invalid' },
      { ...signedLogin(), signatureKey: signedLogin(2).signatureKey },
      { ...signedLogin(), signature: '00' },
    ];
    for (const login of invalid)
      await expect(service.unifiedLogin(login)).rejects.toMatchObject({
        status: 401,
      });
  });
  it('preserves wallet login and rejects a wallet signature for a different stake key', async () => {
    const login = { ...signedLogin(), method: LoginMethod.HOT_WALLET };
    expect(
      jwt.verify((await service.unifiedLogin(login)).access_token).stakeKey,
    ).toBe(login.stakeKey);
    await expect(
      service.unifiedLogin({ ...login, stakeKey: reward(2).to_bech32() }),
    ).rejects.toMatchObject({ status: 401 });
  });
});
