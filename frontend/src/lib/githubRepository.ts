/** Whether an address names a repository on github.com. The API checks that it exists. */
export function isRepositoryAddress(address: string) {
  const input = address.trim();
  try {
    const url = new URL(
      /^[a-z][a-z0-9+.-]*:/i.test(input) ? input : `https://${input}`,
    );
    const [owner, name] = url.pathname.split('/').filter(Boolean);
    return (
      url.protocol === 'https:' &&
      ['github.com', 'www.github.com'].includes(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.port &&
      /^[a-z0-9][a-z0-9-]{0,38}$/i.test(owner ?? '') &&
      /^(?!\.{1,2}$)[a-z0-9._-]{1,104}$/i.test(name ?? '')
    );
  } catch {
    return false;
  }
}
