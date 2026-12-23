import type { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { mapBounded } from '../governance/gateway-actions';
import { drepGivenName } from './drep-given-name';
import { gatewayDrepProfile } from './gateway-drep-profile';

/** Published DRep names from the gateway profile; a name that cannot be read is null. */
export async function gatewayDrepNames(
  chain: BlockfrostService,
  ids: string[],
): Promise<Map<string, string | null>> {
  const unique = [...new Set(ids)];
  const names = await mapBounded(unique, async (id) => {
    const profile = await gatewayDrepProfile(chain, id);
    return profile.status === 'found' && profile.metadata.status === 'loaded'
      ? drepGivenName(profile.metadata.document)
      : null;
  });
  return new Map(unique.map((id, i) => [id, names[i]]));
}
