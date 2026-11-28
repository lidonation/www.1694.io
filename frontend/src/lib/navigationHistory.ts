type NavigationGate = {
  blocks: (url: URL) => boolean;
  request: (url: URL, proceed: () => void) => void;
};
const stateKey = '__1694Navigation';
type Position = { session: string; index: number };
let installed = false;
let gate: NavigationGate | null = null;

export function watchNavigationHistory(nextGate: NavigationGate) {
  gate = nextGate;
  if (!installed) {
    installed = true;
    let position: Position = history.state?.[stateKey] ?? {
      session: crypto.randomUUID(),
      index: 0,
    };
    let approvedIndex: number | null = null;
    let restoring: { url: URL; delta: number } | null = null;
    const push = history.pushState.bind(history);
    const replace = history.replaceState.bind(history);
    replace({ ...history.state, [stateKey]: position }, '');
    // Next also wraps these methods. Keep its state intact and install once,
    // before its passive effect, so both wrappers see every committed entry.
    history.pushState = (data, unused, url) => {
      const next = { ...position, index: position.index + 1 };
      push({ ...data, [stateKey]: next }, unused, url);
      position = next;
    };
    history.replaceState = (data, unused, url) => {
      replace({ ...data, [stateKey]: position }, unused, url);
    };
    window.addEventListener('popstate', (event) => {
      const target: Position | undefined = event.state?.[stateKey];
      if (!target || target.session !== position.session) {
        position = target ?? { session: crypto.randomUUID(), index: 0 };
        replace({ ...history.state, [stateKey]: position }, '');
        return;
      }
      const delta = target.index - position.index;
      if (restoring) {
        event.stopImmediatePropagation();
        if (delta !== 0) {
          history.go(-delta);
          return;
        }
        const traversal = restoring;
        restoring = null;
        gate?.request(traversal.url, () => {
          approvedIndex = position.index + traversal.delta;
          history.go(traversal.delta);
        });
        return;
      }
      if (approvedIndex === target.index) {
        approvedIndex = null;
        position = target;
        return;
      }
      const url = new URL(location.href);
      if (delta !== 0 && gate?.blocks(url)) {
        event.stopImmediatePropagation();
        restoring = { url, delta };
        history.go(-delta);
        return;
      }
      position = target;
    });
  }
  return () => {
    if (gate === nextGate) gate = null;
  };
}
