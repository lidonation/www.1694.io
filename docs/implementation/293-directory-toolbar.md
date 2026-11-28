# Directory search, filters and sort (#293)

Target: `release/2.0.0`. Implements [spec 05, section 5](../specs/ui-ux/05-drep-discovery.md#5-search-filters-sort-and-pages) and the SEO directive on [#293](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/293). Builds on the frame of [#291](291-directory-frame.md).

## Contracts

- The URL parameters and their values are unchanged: `s`, `on_chain`, `campaign`, `type`, `include_retired`, `sort`, `order`, `page`. `lib/directory.ts` holds the one map from control to parameter (`directoryFilters`), the eight sort options and `directoryQuery`, the only URL writer. Every write sets `page=1`.
- `useDirectoryUrl` reads the state from the URL and writes with `router.replace`, so Back leaves the directory ([#298](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/298) relies on it). The URL updates only when the new list arrives; a change made before then builds on the last one written, so a filter chosen during a pending search or another filter is not lost. Nothing reads or writes device storage.
- Search applies 300 ms after typing stops. The clear button and "Clear filters" cancel a pending search. "Clear filters" shows when a filter or a search is applied, removes both in one URL change and keeps the sort.
- From 1024 px the filters are three selects that show "Label: value" and a checkbox. Below, one Filters button carries the count applied and opens a sheet on the shared Modal: three radio groups and a checkbox held as pending choices, applied only by the main button and discarded on close. Both layouts are in the HTML and CSS shows one, so the server response is right at any width without a resize flash.
- The sheet's main button shows the total for the pending choice: `getDRepsTotal` asks `GET /dreps` for `perPage=1` with the pending filters and the current search and reads `totalItems`. Until it arrives, or if it fails, the button reads "Show DReps" and still applies.
- Applied filters show below 1024 px as removable chips. Sort is not a chip: its select shows the value.

## Canonical and robots

No variant matrix was agreed before this work ([#430](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/430) is open). `directoryCanonical` applies this one, through the shared `publicRouteMetadata`:

| View                                                              | Robots            | Canonical                                                                |
| ----------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------ |
| `/dreps/list`, also with `page=1` or the default sort written out | `index, follow`   | The base URL                                                             |
| `?page=N`, N of 2 or more, nothing else                           | `index, follow`   | Itself, `?page=N`                                                        |
| Any search, filter or non-default sort, on any page               | `noindex, follow` | Itself, normalized: known parameters with valid values, in a fixed order |

Tracking and unknown parameters and invalid values never reach a canonical, because it is built from the parsed state, not from the request. Alternates for the six locales carry the same query. Filters and sort are buttons, not links, so a crawler meets no facet links; the browser check asserts that only `page` appears in a link's query on the base list. A page number beyond the last page is still indexable with its own canonical: metadata does not fetch the list to learn the page count.

## Shared controls

`Checkbox` and `RadioGroup` are new in `components/ui/` on UI SDK. `SearchField` takes `onClear`; `SelectButton` takes `showLabel`. All four are on `/en/dev/components` and in [ui-components.md](../ui-components.md). `DRepTableSearch`, `DRepListFilters` and `DRepFilterChips` are deleted and leave the Emotion legacy list. `ListSort` stays for the delegators list.

## Copy and boundaries

Live Penpot reading was not possible (the connected plugin had another file open), so layout follows the ticket text, spec 05 and the shared library; parity with the boards is not claimed. The Filters button has no icon: `sliders-horizontal` is not in the shipped icon set. New strings are in all six catalogs; the five translations are drafts pending [#299](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/299).

Sorting from column headings is [#294](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/294). Menu and sheet dismissal and focus return come from the shared Select and Modal and are not rewritten here.

## Verification

```sh
pnpm --dir frontend format
pnpm --dir frontend lint
pnpm --dir frontend typecheck
pnpm --dir frontend test --maxWorkers=6
pnpm --dir frontend build
pnpm --dir frontend test:directory-browser
```

The browser harness now also GETs the base list, a later page, a filtered search and a sorted list, and checks canonical, robots and that the filter state is in the script-stripped HTML; then runs `directoryToolbar.cy.ts` at 1280 and 375 px: keyboard open and Escape with focus return, each control's URL change, the sheet applying only from its main button, chips, and Back leaving the directory.

Still for a human: compare with the Penpot boards, a screen-reader pass, and the translations.

## Review fixes

- Toolbar controls show pending URL choices immediately. An intermediate server
  response acknowledges only the writes through that URL, preserving newer choices.
  A URL not written by this toolbar replaces pending state.
- Changing the query from another URL cancels an unsent debounced search. A search
  acknowledgement does not erase newer typing.
- The directory navigation browser test retries the complete header query so a
  streamed loading frame cannot leave it holding a detached heading.
- Regression coverage is in `DirectoryToolbar.test.tsx` for intermediate responses,
  toggling a checkbox before acknowledgement, external queries and newer typing.
