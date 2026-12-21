import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { mapBounded } from '../governance/gateway-actions';
import { gatewayDrepProfile } from './gateway-drep-profile';

/** A DRep document's givenName, plain or JSON-LD `@value`; null when blank. */
export function drepGivenName(document: unknown): string | null {
  const body = (document as { body?: { givenName?: unknown } } | null)?.body;
  const given = body?.givenName;
  const text =
    typeof given === 'string'
      ? given
      : (given as { '@value'?: unknown } | null | undefined)?.['@value'];
  return typeof text === 'string' && text.trim() ? text.trim() : null;
}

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
