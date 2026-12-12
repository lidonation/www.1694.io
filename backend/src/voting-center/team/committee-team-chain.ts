import { bech32 } from 'bech32';
import { HttpException } from '@nestjs/common';
import { z } from 'zod';
import type { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { requireCurrentTip } from '../../blockfrost/gateway-governance';
import { committeeHotKey } from '../../auth/role-credential';
import type { DrepTeamChain } from './drep-team-chain';
import type { CommitteeReadOnlyReason } from './committee-team.contract';
import { resolveTeamScript } from './drep-team-chain';
import type { TeamIdentity } from './team-storage.contract';

const member = z.object({
  cold_id: z.string(),
  cold_has_script: z.boolean(),
  hot_id: z.string().nullable(),
  hot_has_script: z.boolean().nullable(),
  expiration_epoch: z.number().int().nonnegative(),
  status: z.enum(['authorized', 'resigned', 'expired', 'not_authorized']),
});
type Chain = Pick<
  BlockfrostService,
  'readGatewayGovernance' | 'getScript' | 'getNativeScript'
>;
/** Only canonical tagged cold credentials select a committee team. */
export function committeeColdCredential(value: string) {
  try {
    const { prefix, words } = bech32.decode(value, 128);
    const bytes = Buffer.from(bech32.fromWords(words));
    if (
      prefix !== 'cc_cold' ||
      bytes.length !== 29 ||
      ![0x12, 0x13].includes(bytes[0]) ||
      value !== value.toLowerCase()
    )
      throw new Error('cold');
    return value;
  } catch {
    throw new HttpException('invalid_committee_cold_credential', 400);
  }
}
/** No committee cache: authority, including its network and epoch, is checked for every operation. */
export async function resolveCommitteeTeam(
  chain: Chain,
  raw: string,
  network: TeamIdentity['network'],
): Promise<
  DrepTeamChain & {
    voterCredential: string | null;
    reason: CommitteeReadOnlyReason | null;
  }
> {
  const credential = committeeColdCredential(raw);
  try {
    const tip = z
      .object({
        data: z.object({ network: z.literal(network) }),
        epoch: z.number().int().nonnegative(),
      })
      .parse(await chain.readGatewayGovernance('tip'));
    const snapshot = z
      .object({
        epoch: z.literal(tip.epoch),
        no_confidence: z.boolean(),
        members: z.array(member),
      })
      .parse(
        requireCurrentTip(
          'committee',
          await chain.readGatewayGovernance('committee', { epoch: tip.epoch }),
        ).data,
      );
    const seats = snapshot.members.filter((m) => m.cold_id === credential);
    if (seats.length > 1) throw new Error('Ambiguous committee');
    const seat = seats[0];
    if (seat) {
      const bytes = Buffer.from(
        bech32.fromWords(bech32.decode(credential, 128).words),
      );
      if (seat.cold_has_script !== (bytes[0] === 0x13))
        throw new Error('Cold credential tag mismatch');
    }
    let reason: CommitteeReadOnlyReason | null = null;
    if (snapshot.no_confidence || !seat) reason = 'removed';
    else if (seat.status === 'resigned') reason = 'resigned';
    else if (seat.status === 'expired' || seat.expiration_epoch < tip.epoch)
      reason = 'term-expired';
    else if (seat.status === 'not_authorized' || !seat.hot_id)
      reason = 'no-hot-credential';
    const voterCredential = seat?.hot_id ?? null;
    if (reason)
      return {
        credential,
        voterCredential,
        retired: true,
        reason,
        kind: 'key' as const,
        signerKeyHashes: [],
      };
    const hot = committeeHotKey(voterCredential);
    if (!hot || hot.script !== seat.hot_has_script)
      throw new Error('Invalid hot credential');
    const resolved = hot.script
      ? await resolveTeamScript(chain, hot.hash)
      : { kind: 'key' as const, signerKeyHashes: [hot.hash] };
    return {
      ...resolved,
      credential,
      voterCredential,
      retired: false,
      reason: null,
    };
  } catch {
    throw new HttpException('chain_unavailable', 503);
  }
}
