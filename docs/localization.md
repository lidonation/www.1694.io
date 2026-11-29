# Localization foundation

[Issue #251](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/251)
implements the routing and message foundation for release 2.0. The governing
requirements are [redesign brief section 7](specs/ui-ux/01-redesign-brief.md#7-coverage-matrix)
and [language precedence](specs/ui-ux/04-wallet-and-ownership.md#153-theme-and-language-one-setting-two-places).

## Routing and storage contract

`frontend/src/constants/locales.ts` owns `en`, `de`, `ja`, `sw`, `zh` and `vi`.
The shared `src/i18n/routing.ts` config feeds both next-intl navigation and the
Next proxy. Locale prefixes stay unchanged and always win. Locale detection and
locale cookies are disabled in next-intl, including its navigation helpers.

A bare address receives a small noncached HTML document from `src/proxy.js`.
Its inline browser script chooses the language before loading an application page:

1. An explicit supported locale segment is left alone.
2. Otherwise read `language` from `{ "v": 1, "language": "sw" }` in the existing
   `1694.preferences` local storage entry.
3. Otherwise use `navigator.language` when its base language is supported.
4. Otherwise use English.

The redirect uses `location.replace`, retaining the path, query and fragment.
An unrecognized first segment remains part of the path, as before; it is not
silently removed. Prefix matching is by whole segment, so `/enough` is not English.
Storage denial, malformed JSON, unsupported stored values and other versions do
not prevent the browser/default fallback. No local preference is sent to the
server. APIs and asset requests bypass localization.

Without JavaScript, the document offers a normal link to the same path in English.
This is deliberately a browser redirect, not an HTTP redirect: the server cannot
read local storage. The shared [preferences store](implementation/323-site-preferences.md) owns all
seven validated fields and the header language writer. It preserves recognized
sibling choices and discards unknown data when writing. The redirect foundation
only reads the language field; controls use `setPreference` rather than writing
local storage directly. The Preferences dialog remains #325.

## Messages

English is the source at `frontend/messages/en.json`. All six catalogs have
`shell`, `home`, `learn`, `system` and `common` namespaces. `Index.title` remains
for compatibility. Add keys to English and all five translations together.
The initial translations are drafts, not native-speaker sign-offs.

`getLocaleMessages` recursively overlays translations on English. A missing,
empty or structurally incompatible translated leaf uses the English text and
warns once per locale/key in development, with no production warning. Server
configuration and the client provider share this behavior. An unexpected key or
formatting error produces a human-readable unavailable message, never a raw key.
ICU interpolation happens after the catalog merge.

New screens use `useTranslations` or server `getTranslations` with a namespace.
Existing screens keep their hardcoded English until their redesign. Do not put
DRep-authored text or CIP content through the message translator.

## Formatting

The request config and `IntlProvider` supply the same named `intlFormats`.
Use next-intl `useFormatter()` in client components or `getFormatter()` on the
server. Non-React code can use `createLocaleFormatters(locale)`.

```ts
const format = createLocaleFormatters(locale);
format.number(1234.56, "decimal");
format.dateTime(date, "date");
formatAda(format, 5_214_880_112, { compact: true }); // English: ₳ 5.21B
formatAda(format, 212_460_000, { compact: true }); // English: ₳ 212.46M
formatAda(format, amount); // Full, with two fraction digits
```

`formatAda` prefixes the ada sign with a nonbreaking space and delegates the
number, decimal separators and compact units to next-intl. Japanese and Chinese
use their own compact units rather than English M/B suffixes. UTC is the shared
initial date time zone to avoid server/client host-zone differences.

Preference-sensitive displays use `AdaAmount`, `DateValue` and `TimeOfDay` from
`components/formatting/Values`. Their pure functions in `lib/valueFormatters.ts`
take the active locale and the corresponding store preference explicitly. Lists
follow the choice, headlines stay compact and signing is always full with up to
six decimals. Exact values use focusable SDK tooltips. Dates retain ISO datetime
and chain epochs; relative labels update each minute without live announcements.
See [#326's contract and legacy-call inventory](implementation/326-shared-formatters.md).

## Local checks

Run from `frontend/` with the pinned Node and pnpm versions:

```sh
pnpm format
pnpm lint
pnpm typecheck
pnpm test --maxWorkers=6
pnpm build
pnpm start --port 3000
# In a second terminal:
pnpm exec cypress run --config baseUrl=http://localhost:3000,video=false,retries=0 \
  --spec cypress/e2e/Locales/locales.cy.ts
```

Vitest tests check key parity (including missing and extra paths), fallback,
server/client configuration, routing precedence, cookies and compact formatting.
The locale Cypress spec checks all six document languages against the built site.
Cypress runs in one browser; cloud parallelization is not required.
