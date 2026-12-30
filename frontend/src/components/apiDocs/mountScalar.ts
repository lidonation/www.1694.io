import { ApiReference } from '@scalar/api-reference';
import {
  createApp,
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  shallowRef,
} from 'vue';
import '@scalar/api-reference/style.css';
import './scalar-theme.css';
import { type ApiSpec, TRY_IT, type TryItTarget } from './spec';

type HostContent =
  { part: 'introduction' | 'filter' } | { part: 'tryIt'; target: TryItTarget };
/** An element inside the reference that one of our own parts fills. */
export type Host = HostContent & { id: number; element: HTMLElement };

type Options = {
  spec: ApiSpec;
  onHosts: (hosts: Host[]) => void;
};

const examples = ['shell/curl', 'js/fetch', 'python/requests'] as const;

/**
 * Shows the reference in `container` and returns the function that removes it.
 * The parts Scalar has no room for are handed over as hosts.
 */
export function mountScalar(
  container: HTMLElement,
  { spec, onHosts }: Options,
): () => void {
  let hosts: Host[] = [];
  let nextId = 0;
  const { scrollRestoration } = window.history;

  /** `place` puts the element elsewhere, and may return how to stop trying. */
  const host = (
    content: HostContent,
    place?: (element: HTMLElement) => (() => void) | undefined,
  ) =>
    defineComponent({
      setup() {
        const root = shallowRef<HTMLElement>();
        let element: HTMLElement | undefined;
        let stopPlacing: (() => void) | undefined;
        const id = nextId++;
        onMounted(() => {
          if (!root.value) return;
          element = document.createElement('div');
          element.dataset.sitePanel = content.part;
          root.value.append(element);
          stopPlacing = place?.(element);
          hosts = [...hosts, { ...content, id, element }];
          onHosts(hosts);
        });
        onBeforeUnmount(() => {
          stopPlacing?.();
          element?.remove();
          hosts = hosts.filter((other) => other.id !== id);
          onHosts(hosts);
        });
        return () => h('div', { ref: root });
      },
    });

  /** The third column: after the code example and before the example answer. */
  const besideExample = (element: HTMLElement) => {
    const move = () => {
      const example = element
        .closest('.operation-layout')
        ?.querySelector('.examples .request-card');
      example?.after(element);
      return Boolean(example);
    };
    if (move()) return undefined;
    // Scalar builds the endpoint first and adds its example a moment later.
    const added = new MutationObserver(() => {
      if (move()) added.disconnect();
    });
    added.observe(container, { childList: true, subtree: true });
    return () => added.disconnect();
  };

  const tryIt = defineComponent({
    // Not a declared prop: Vue would rename it to camel case.
    inheritAttrs: false,
    setup(_, { attrs }) {
      const target = attrs[TRY_IT] as TryItTarget;
      const panel = host({ part: 'tryIt', target }, besideExample);
      return () => h(panel);
    },
  });
  /** In place of the document's own title and description, which CSS hides. */
  const introduction = host({ part: 'introduction' }, (element) => {
    const section = container.querySelector('.introduction-section');
    (section ?? container).prepend(element);
    return undefined;
  });
  const filter = host({ part: 'filter' });

  const app = createApp({
    render: () =>
      h(
        ApiReference,
        {
          configuration: {
            content: spec,
            theme: 'none',
            layout: 'modern',
            // One set of variables, whatever the theme: see scalar-theme.css.
            forceDarkModeState: 'light',
            hideDarkModeToggle: true,
            withDefaultFonts: false,
            telemetry: false,
            agent: { disabled: true },
            mcp: { disabled: true },
            persistAuth: false,
            showDeveloperTools: 'never',
            // Its request window has cookies and a link to another site.
            hideTestRequestButton: true,
            hideClientButton: true,
            hideOpenInAiLinks: true,
            // Opens a window of results; ours filters the list in place.
            hideSearch: true,
            hideModels: true,
            documentDownloadType: 'none',
            defaultOpenAllTags: true,
            // The response fields are part of the explanation.
            expandAllResponses: true,
            httpClients: [...examples],
            defaultHttpClient: { targetKey: 'shell', clientKey: 'curl' },
            plugins: [
              () => ({
                name: 'site-parts',
                extensions: [{ name: TRY_IT, component: tryIt }],
                views: { 'content.end': [{ component: introduction }] },
              }),
            ],
          },
        },
        { 'sidebar-start': () => h(filter) },
      ),
  });
  app.config.idPrefix = 'api-reference';
  app.mount(container);

  // Scalar scrolls to the endpoint in the address. Without one, that is the top.
  const { pathname } = window.location;
  const toTop = () => {
    if (window.location.pathname === pathname && !window.location.hash)
      window.scrollTo(0, 0);
  };
  window.addEventListener('popstate', toTop);

  return () => {
    window.removeEventListener('popstate', toTop);
    app.unmount();
    // Scalar leaves these behind.
    window.history.scrollRestoration = scrollRestoration;
    document.body.classList.remove('light-mode', 'dark-mode');
  };
}
