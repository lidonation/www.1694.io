# What `/v1` promises, and where it is defined (#901)

Each `/v1` route has one definition in `backend/src/public-api/*.routes.ts`: its path, input, output, example
and cache time. `@PublicRoute(definition)` serves it, and `pnpm openapi` writes
`backend/src/public-api/openapi.json` from it. The description of the API therefore cannot fall behind.

The routes run on the pods of [#900](900-public-api-pods.md).

## Requirements

- **R1.** Every `/v1` route has a definition, and every definition has a route.
- **R2.** The output schema is an allowlist. A field it does not name is dropped.
- **R3.** `GET /v1/governance-actions` lists actions and `GET /v1/governance-actions/{id}` gives one. They use
  the readers behind the site's own routes.
- **R4.** No stake address comes in or goes out, in bech32 or hex.
- **R5.** All routes share one page shape, one error shape, amounts, dates and freshness.
- **R6.** A source that cannot be read is a `503`, never an empty list.
- **R7.** CI fails when the committed file is out of date, or breaks what the last release promised.
- **R8.** The file is valid OpenAPI 3.1 and is served at `/v1/openapi.json`.
- **R9.** `CONTRIBUTING.md` asks for the definition to change together with public data.

## Shared rules

| Rule | Form |
| --- | --- |
| One record | `{ data, freshness }` |
| A list | `{ data: [], page: { number, size, totalItems, totalPages }, freshness }` |
| Page input | `page` from 1, `pageSize` 1 to 50, 20 when left out |
| Freshness | `{ updatedAt, epoch, stale }`. `stale` is true when the data is more than two epochs behind the chain |
| Error | `{ statusCode, message, issues? }`. `issues` names each input that was refused |
| Amounts | Strings in lovelace. The name ends in `Lovelace` |
| Dates | ISO 8601 in UTC |
| Null | There is none, or it is not known. The field's description says which |

The largest page is 50, although the site's own list allows 100. A title and an amount each take a gateway
call, and a pod makes four at a time. The limit can be raised later without breaking anyone, but not lowered.

## Stake addresses

- A request with a stake address anywhere in its path or query gets a `400`, before any route sees it.
- Fields that hold one are left out of the schemas, such as the deposit return address and the accounts that
  receive a withdrawal. Only the total of a withdrawal is given.
- Authors write stake addresses in their texts and titles. Each is replaced with `[stake address removed]` in
  every answer and error, so the text differs there from the document whose hash is on chain.

Payment addresses (`addr1…`) in an author's text are left as they are.

## Failed reads

The site shows an action without its title, amount or votes when one of them cannot be read. `/v1` answers `503`
instead, because other people store its answers. `strict-gateway.ts` holds this difference.

The votes of an action need the committee, so the pods get the app's `COMMITTEE_SNAPSHOT_NETWORK` and
`COMMITTEE_EPOCH_SEMANTICS`. While those are unset, `GET /v1/governance-actions/{id}` answers `503`. The log
names each source that failed and why.

The parameters that an action changes decide who votes on it and the thresholds. When they cannot be read, the
answer is `503` too.

These pods cannot reach IPFS. The site tries IPFS for a document the gateway has not read; here such a document
has the state `unavailable` and the title is null.

## Status of an action

After the last voting epoch the chain can still ratify an action. Until it records an outcome, both routes say
`pending`; the site's own record already says `expired`. Once an expired action is removed, the list says
`dropped`, and the single record says `expired` with a date in `dropped`.

Committee ballots are counted by seat, with the seats that did not vote, as on the site.

## What may change in `/v1`

`ci/check-public-api-spec.mjs` compares the file with the one in the newest `vX.Y.Z` tag. It knows the safe
changes and refuses every other one.

| Safe | Needs `/v2` |
| --- | --- |
| A new route, field, header or optional input | Removing or renaming any of them |
| A larger limit or one more accepted value on an input | A smaller limit, a new limit or a new required input |
| New words in a description or example | Another type, or a field that can now be null |
| | A new value in a field of an answer that has a fixed set of values |

Before the first release with a spec there is nothing to compare, so the check passes.

## Adding to the API

1. Add the field or the route to a `*.routes.ts` file. A new route also goes in `routes.ts` and gets a
   `@PublicRoute` method.
2. If it reads a new table, add that table in `database-access.ts`.
3. Run `pnpm openapi` in `backend`, and add a line to `CHANGELOG.md`.

## Test cases

| Requirement | Test |
| --- | --- |
| R1, R2, R3, R5, R6 | `backend/src/public-api/governance-actions.http.spec.ts` |
| R4 | The same file, `stake-address.spec.ts` and `openapi.spec.ts` |
| R7 | `openapi.spec.ts` and `ci/tests/check-public-api-spec.test.mjs` |
| R8 | `openapi.spec.ts` |
