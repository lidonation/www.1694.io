# The records of people behind the entities (#917)

Who publicly leads or represents each entity, with a source for every role. The rules come from the [spec](../specs/911-entity-directory-views.md#people), and the storage from [#915](915-people-and-relationships.md).

## Where the records are

In the private GitLab project `voltaire/entity-people`, one dated file for each collection. **No name goes into this repository**, its issues or its merge requests, because this repository is public. The ticket planned a catalogue file here. The spec changed that.

The first collection was read on 31 December 2026. All 173 entities were looked at. 86 have at least one person, with 178 people and 237 roles in total. The other 87 are listed in that project, each with the reason.

## What counts as a source

- The entity's own site: a team page, a legal notice, an article or an announcement.
- The text of an enacted proposal. Only this makes someone a `proposal_lead`.
- A Project Catalyst proposal that the entity wrote about itself, for an entity without a team page.

Not used: directories, interviews on other sites, social media posts, invoices and signed agreements. Some Amaru agreement files hold home addresses, so they are never used or linked.

Also left out:

- Anyone the source names by first name or initial only. A name used as a public pseudonym is kept as it is, and is never connected to another name.
- Heads of departments, advisers and other staff.
- Clients and partners quoted on an entity's site, and leaders of another company shown there.

One person has roles at two entities only when a source shows that it is the same person. A matching name is not enough.

No profile links are recorded yet.

## Writing the evidence

Quote the role as the source words it, then give the address:

```
Named with the words "Founder & CEO": https://example.test/team
```

`sources` looks for the quoted words beside the name, as whole words. For a profile link, it looks for the name and the link. When the source is an article or a letter, say so and give its date if it has one, because the person may have left since then.

## Checking

Run in `backend`:

```sh
pnpm exec ts-node scripts/people.ts check path/to/people.json
pnpm exec ts-node scripts/people.ts sources path/to/people.json
pnpm exec ts-node scripts/people.ts sample path/to/people.json
```

- `sources` opens every address once. It cannot read a page that is built by a script, so open what it reports in a browser. A site can also refuse a request now and then, so run it twice.
- `sample` picks one source in five by its content, so the same file always gives the same list. Put it in the merge request of the private project. A second person opens each one.
- The output holds IDs and addresses and no names. An address can still contain a name, so keep the output out of public places.

## Approved wording and contact

Approved for Lido Nation on 31 December 2026:

- **Why a person is listed:** "The company or an enacted proposal names them in this role."
- **Removal contact:** `hello@1694.io`

## Going live

1. The second reader agrees with the sample, and the merge request in the private project is merged.
2. On Preview, import a file with one invented person who has two roles. Remove them, import the file again, and check that it reports `skipped 1 removed people`. The ID of the invented person stays in `removed_people`.
3. Import the records on Preview, then on mainnet.

Until #918 to #920 are live, nothing shows a person on the site.
