import {
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { outboundFetch } from '../common/http/shared/http-client';
import { REPOSITORY_REF } from '../entity-registry/entity-registry.schema';

/** `owner/name` in lower case from an address on github.com, also one of a page inside the repository. */
export function repositoryRef(address: string): string | null {
  const input = address.trim();
  const url = URL.parse(
    /^[a-z][a-z0-9+.-]*:/i.test(input) ? input : `https://${input}`,
  );
  if (
    !url ||
    url.protocol !== 'https:' ||
    !['github.com', 'www.github.com'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.port
  )
    return null;
  const [owner, name] = url.pathname.toLowerCase().split('/').filter(Boolean);
  const ref = `${owner}/${name?.replace(/\.git$/, '')}`;
  return name && REPOSITORY_REF.test(ref) ? ref : null;
}

const ask = async (path: string, init: { method: string }) => {
  try {
    const response = await outboundFetch(`https://github.com/${path}`, {
      ...init,
      redirect: 'manual',
      upstream: 'github',
      cache: 'no-store',
      timeoutMs: 6000,
    });
    // Only the answer's status and address matter; a list of refs can be large.
    await response.body?.cancel();
    return response;
  } catch {
    return null;
  }
};
const unanswered = () =>
  new ServiceUnavailableException(
    'GitHub did not answer. Try again in a few minutes',
  );

/**
 * The public repository at an address, under the name it has now. It asks github.com as any
 * visitor would: the GitHub token belongs to the queue alone.
 */
export async function findRepository(address: string): Promise<string> {
  const ref = repositoryRef(address);
  if (!ref)
    throw new UnprocessableEntityException(
      'This is not the address of a GitHub repository, such as https://github.com/owner/name',
    );
  // Pages such as github.com/topics/react look like a repository, so ask as `git clone` does.
  const clone = await ask(`${ref}.git/info/refs?service=git-upload-pack`, {
    method: 'GET',
  });
  if (clone?.status === 401 || clone?.status === 404)
    throw new UnprocessableEntityException(
      'There is no public repository at this address on GitHub',
    );
  if (clone?.status !== 200) throw unanswered();
  // Only the page says that a repository has another name now.
  const page = await ask(ref, { method: 'HEAD' });
  if (page?.status === 200) return ref;
  const renamed =
    page?.status === 301
      ? repositoryRef(page.headers.get('location') ?? '')
      : null;
  if (!renamed) throw unanswered();
  return renamed;
}
