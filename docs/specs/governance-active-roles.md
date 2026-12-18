# Governance active roles

Builds on [Voting Center role sign-in](voting-center-role-sign-in.md).

## Problem

A browser can hold proofs for several governance roles at once: every sign-in sets a per-role cookie (`__Host-governance1694-<role>`), and a stake-account login whose stake key is bound to a DRep by a profile claim (`signature.type = 'drep_session'`) is issued both the `drep` and `stakeholder` role cookies. Authorization, however, read only the single *active* cookie. A claimed DRep who signed in with their stake account was therefore treated as a delegator, which requires an on-chain DRep delegation, and was refused DRep actions and DRep notifications until they switched role by hand.

Delegation is not the bond between a stake account and a DRep. The claim is.

## Rules

1. **Verified roles are a set.** Each per-role cookie is an independent, re-checked proof. The active cookie only chooses which role the Voting Center shows by default.
2. **Role-specific actions check the role they need, not the active role.** `require(request, role)` authorizes from that role's own cookie. A `delegator` action accepts the `delegator` cookie, else the `stakeholder` cookie (a stakeholder acts as a delegator), and still re-reads delegation eligibility. When the role has no cookie, the active cookie is used if it holds that role; otherwise the request is refused with `wrong_governance_role`.
3. **Notification endpoints name their role.** Reads of preferences, subscriptions, Telegram, Discord and the Voting Center inbox take an optional `role` query parameter; writes already send the expected `role` and `credential`, and that role now selects the proof. Without a role, the active role is used, as before. The role only selects among the browser's own proofs; the credential always comes from the verified token.
4. **The claim link grants the DRep role on stake-account login.** No delegation check gates it; the DRep key's registration is re-read as for any DRep session.
5. **The notification surfaces use the verified role list** (`GET /auth/governance/roles`, which now resolves a stakeholder's delegation so a client can tell whether it acts as a delegator). The settings page and the notification drawer act for one notification role: the one the person picked, else the first of `drep`, `committee`, `spo`, `delegator` they hold. When more than one is held, the settings page offers a role picker; the choice is shared with the drawer and kept per browser.
6. Unchanged: endpoints that act for "whatever the Voting Center shows" (ballot, sentiment read, offline role votes) keep using the active role. Logout and `DELETE /auth/governance/session` clear every role cookie.

## Test cases

Backend (`governance-session.spec.ts`, notification controller specs):

- A request with a `drep` role cookie and an active `stakeholder` cookie passes `require(request, 'drep')` as the DRep and `require(request, 'delegator')` as the delegator.
- A request whose only cookie is the active one still passes `require` for that role and is refused for another.
- A `delegator` requirement with only a `stakeholder` role cookie is satisfied, and refused when the stake key is not delegated.
- `require(request, 'drep')` with neither a `drep` role cookie nor an active DRep cookie is refused with `wrong_governance_role`.
- A notification read with `?role=drep` answers for the DRep proof while the active cookie is a stakeholder; an unknown role value is rejected with 400.
- The Discord consent callback completes for whichever verified role started the link.
- `GET /auth/governance/roles` lists a delegated stakeholder with its `delegatedTo`.

Frontend:

- A stake-account login holding a linked DRep role loads notification settings as the DRep without any delegation.
- With DRep and delegator roles verified, the settings page shows a role picker, and switching it reloads the settings for the chosen role with `role` sent on every read and write.
- The drawer inbox follows the same notification role.
