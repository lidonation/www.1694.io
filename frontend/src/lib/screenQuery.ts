/**
 * A media query as the `subscribe` and snapshot pair `useSyncExternalStore`
 * takes. Unlike `innerWidth`, reading it does not force a page layout.
 */
export function screenQuery(query: string) {
  return {
    subscribe(onChange: () => void) {
      const media = window.matchMedia(query);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    matches: () => window.matchMedia(query).matches,
  };
}
