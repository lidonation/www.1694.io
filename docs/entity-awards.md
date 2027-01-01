# Awards of an entity (#887)

`GET /entities/:slug/awards` lists everything an entity was funded for, whoever paid.
The types are in `backend/src/entity-registry/entity-awards.contract.ts`.

| Source | Counts when | Amount |
| --- | --- | --- |
| `cardano-treasury` | The withdrawal is enacted and the entity is its recipient | `withdrawn` |
| `intersect-grants` | The grant is awarded | `awarded` |
| `alphagrowth` | The grant is awarded | Not published for each grant |
| `cardano-builder-dao` | The round paid the member | `paid` |
| `amaru` | At least one payment was made | `paid`, in the currency of the agreement |
| `project-catalyst` | The proposal was funded | `received`, with `awarded` when it differs |

- A request that was not funded is not here. It stays in `GET /entities/:slug/proposals`.
- A withdrawal is tied to an entity as an action, through its budget proposal, or both. It is one
  award, under `cardano-treasury`. An entity that only administers it did not receive it.
- `reached` is what the chain says a withdrawal has paid the entity so far. It is absent when no
  project is matched, when one project pays for several withdrawals, or when another entity received
  the withdrawal too.
- `sources` gives each source its own totals, by currency. Nothing is added across sources or
  converted. Awards without a published amount, and awards another entity received too, are counted
  there and are in no total.
- A Catalyst award has `shared: null`. Catalyst Explorer lists a team's proposal under each of its
  companies, and does not say how they split it. About 80 proposals are linked to more than one
  entity, so Catalyst totals of two entities must never be added together.
- A source that cannot be read is `unavailable`, and the others still answer. A tie to a record
  that nobody has does this too, so a typo cannot hide an award.
- The treasury transfer that paid for a Catalyst fund is the same ada as the awards of that fund. The
  Catalyst panel names it (#928), but it is not an award: it is in no total here or in the
  directory. See [the spec](specs/922-treasury-before-governance.md#transfers-and-catalyst-funds).
- Catalyst awards have no date. Catalyst Explorer's `funded_at` is the same day for most awards of
  Funds 11 to 13, long after their votes.
- The four entities that are funding groups answer `{ kind: 'on group page', groups }`.

A new funding group that entities are tied to needs a source in `GROUP_SOURCES`; a test fails
without one. A reviewer's tie to a group that has none is left out, and the backend logs a warning.
