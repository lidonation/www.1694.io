import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { TextDecoder, TextEncoder } from 'node:util';

// Older jsdom environments omit the browser encoders Mesh needs at import time.
if (typeof globalThis.TextEncoder === 'undefined') {
  Object.defineProperty(globalThis, 'TextEncoder', {
    configurable: true,
    writable: true,
    value: TextEncoder,
  });
}
if (typeof globalThis.TextDecoder === 'undefined') {
  Object.defineProperty(globalThis, 'TextDecoder', {
    configurable: true,
    writable: true,
    value: TextDecoder,
  });
}

// Forms are tested with their plain text box, which people get until the
// formatted view loads. MarkdownEditor.test.tsx covers the formatted view.
vi.mock('@/components/editor/loadRichTextEditor', () => ({
  loadRichTextEditor: () => new Promise(() => {}),
}));

// Tests describe a site with ADA Handles on unless a case switches them off.
process.env.NEXT_PUBLIC_ADA_HANDLE_ENABLED ??= 'true';

declare global {
  var __UI_SDK_STRICT__: boolean | undefined;
}
// beta.10's pagination primitive fails its own focus self-check when it is
// defined; load it once unchecked, then keep every render strict.
globalThis.__UI_SDK_STRICT__ = false;
await import('@ui-sdk/core/pagination');
globalThis.__UI_SDK_STRICT__ = true;

// Server-render and build-script tests run in the node environment.
if (typeof document !== 'undefined') {
  window.matchMedia ??= (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
  });
  // jsdom lacks these, or has them without the parts ui-sdk needs.
  HTMLElement.prototype.showPopover = function () {};
  HTMLElement.prototype.hidePopover = function () {};
  Element.prototype.getAnimations = () => [];
  Element.prototype.scrollIntoView = function () {};
  Element.prototype.checkVisibility = () => true;
  Element.prototype.getClientRects = () => [] as unknown as DOMRectList;
  document.elementFromPoint = () => null;
  document.elementsFromPoint = () => [];
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  document.head.append(
    Object.assign(document.createElement('style'), {
      textContent: '[popover] { display: block !important }',
    }),
  );

  afterEach(cleanup);
}
