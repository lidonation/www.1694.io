# Entity Edit details (#515)

Frontend for [work item 515](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/515) and [spec 17 §11.1](../specs/ui-ux/17-entities.md#111-edit-details), on the API of [#514](514-entity-details.md). Target: `release/2.0.0`.

## The tab

`/cardano-treasury-funded-entities/<slug>/edit` renders the form only when the server says the session manages the profile (`EntityOwnerAccess`, #511). Anyone else keeps the public profile at that address, and the details are never read for them.

- **Checked before it shows**: name, logo, website. A change waits for a person at Lido Nation; the field reads "Waiting for review since <date>" and says what the public still sees. The newest refusal shows its date and the reviewer's reason, verbatim and untranslated.
- **Shows at once**: description, X, GitHub, Cardano Forum, published on save.
- The form opens on the value waiting where there is one, else the public value, and sends only fields that changed. A description is sent exactly as written; links and the name lose outer spaces. Saving the public value of a waiting field withdraws that change (the API's rule) and the page says so.
- Limits mirror the API: name 200, description 280, links 2,048 characters, counted as UTF-16 code units like the API. The description has no `maxlength`: the count is shown, announced politely after typing pauses, and the 281st character is refused with "That is N characters. The limit is 280." instead of being cut.
- Links need `https://`; X, GitHub and the forum need their own hosts, as the API does.
- Emptying a field that has a value is refused with its own message: the API cannot clear a detail, so a manager is pointed to a dispute rather than having the edit silently ignored.
- Logo: PNG only (the API refuses SVG, so the spec's "PNG or SVG" is narrowed), at least 256 px each side, at most 1 MB and 16 megapixels, checked from the file's own header before sending and again by the API. It cannot be sent without the rights statement, by mouse or keyboard. A logo waiting for review is read from the API's private route with the session.
- States: default; validation errors (a summary that takes focus and a message under each field); saved (what shows now, what waits, what was withdrawn, in words); could not save (nothing changed, the form keeps what was entered; a field the API refused is marked). Leaving with unsaved changes uses the shared dialog (`useUnsavedChanges`, work `profile`).

### Save and reconnect safety

The details and ownership reads do not refetch on network reconnect, which would unmount the dirty form. A successful PATCH advances the form baseline before re-reading the server. If that read fails, saved text and the selected logo remain clean; a later text-only save does not upload the same logo again.

## Changes waiting (reviewers)

`/entity-review/changes` lists `GET /entity-review/details`: for each change, which profile (its public name and address, added to the queue response here), when it was asked for, and the value shown now beside the one asked for. Approve, or refuse with a reason that cannot be empty and is sent as written. A change decided elsewhere (409) says so. (Superseded by #615: the queue is now `/review/changes`, one item per entity saved together; `/entity-review/changes` redirects there.)

The address is reached by typing it: no header, footer or menu link, `noindex, nofollow`, not in the sitemap. An account the server does not list as a reviewer (404/401) gets the site's not-found page; the page never decides this from the wallet. The full reviewer screens remain #510, waiting on design #494; this queue is the part #510 says #515 adds, and #510 can move it into its layout.

## Strings

`entityEdit` and `entityReview` in `frontend/messages/en.json`. The other five languages are unreviewed drafts for the community review of #523. Not translated: the entity's name, its description and links, and a reviewer's reason.

## Verification

- `pnpm --dir frontend exec vitest run src/tests/lib/entityDetails.test.ts src/tests/services/entityDetails.test.ts src/tests/components/entities/EntityEditDetails.test.tsx src/tests/components/entities/EntityEditTab.test.tsx src/tests/components/entities/EntityDetailQueue.test.tsx`
- Browser: build with `NEXT_PUBLIC_NETWORK_ID=0 NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19680 pnpm build`, then `pnpm --dir frontend test:entity-edit-details-browser`. A stateful copy of the #514 API on 19680 (profile fixture 19682, archive 19683) serves the production app on 19681: the manager changes the description and the name, sees the first on the public profile and not the second, approves as a reviewer, and sees the second.
- Backend queue shape: `pnpm --dir backend exec vitest run --config test/vitest-e2e.config.mts test/entity-details.e2e-spec.ts` with `ENTITIES_TEST_DATABASE_URL`.

## Rollout

No new environment variable, secret, migration or service. The backend change adds two fields to an existing reviewer response. Deploy with the ordinary release; smoke-check one save and one approval on Preview with a reviewer test wallet.
