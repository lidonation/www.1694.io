# Committee teams: integration boundary (#653)

This change is backend groundwork, **not a working committee team workflow**.
It targets `release/2.0.0` and extends the shared rules from #598 / !1007 rather
than implementing a second team engine. Specs 24 and 25 §7.7 remain the contract.

## Implemented rules

- Internal team identity is network + canonical cold credential. Explicit drafter
  and approver roles are separate from proven signer keys.
- Reconciliation against a fresh, trusted chain snapshot removes obsolete
  signing keys, retains other roles, leaves approved drafts intact, and returns
  discard events for old signing transactions. Signing drafts return to approved
  with a new revision; content and approvals are preserved. New keys are unjoined.
- Expired, resigned, removed and unauthorised members are read-only, with their
  chain-sourced reason and date. Mutation policy denies drafting, approval,
  building, signing and invitations. Ballot selection accepts approved drafts only.
- Native witness collection uses the existing implementation for either a DRep
  or committee hot-script voter. It checks the expected role, script hash, named
  signers, funding witnesses, signatures and validity interval before assembly.
- CIP-179 committee script answers encode role 2 and a script credential. Native
  answers use required signers or linked-vote binding; Plutus answers remain
  unavailable on unlinked surveys. This encodes metadata, not Plutus evaluation.

## Required integration, not supplied here

#598's merged !1007 contains pure rules only. It does not supply team storage,
team membership/invitation APIs, a script transaction builder or team screens.
Those prerequisites must be completed and reused before #653 can be Ready.

1. Resolve the current cold-to-hot relationship, credential kind and script from
   the chain on **every request**. Never accept `CommitteeChainSnapshot` from a
   browser or use a cached snapshot as authority. Preserve the credential tag;
   Preview and Preprod must not share identity just because both use network ID 0.
2. Authenticate team membership and signer proofs, including all three joining
   methods and replay protection. Existing role login still rejects script hot
   credentials. `provenSignerKeyHashes` must only contain verified proofs.
3. Persist reconciliation, membership, draft revisions, history and transaction
   invalidation in one locked transaction. Refuse all mutations on chain outage.
   Recheck at submission; discard intents alone do not revoke a kept transaction.
4. Feed effective roles into `updateTeamDraft`: explicit roles plus `signer` only
   when a current proven key remains. Keep its ownership, approval and conflict
   checks. `committeeTeamCan` is a coarse capability check, not a replacement.
5. Store approved ballot entries, publish rationales at Sign all, build/collect
   each transaction and submit it independently when complete. Recheck approved
   revision, funding, eligibility and UTxO liveness under the submission lock.
6. Add the Penpot committee team/signatures screens in six catalogs, no team note
   key, network sentiment, responsive/keyboard checks and the three signing modes.
7. Evaluate supported Plutus committee votes before signing/submission or refuse
   explicitly. Verify a real 2-of-3 committee hot-script vote on Preview and its
   indexed survey response. Local cryptographic fixtures are not chain acceptance.

The pure rules are tested in `committee-team.spec.ts`, `native-vote-witnesses.spec.ts`
and `script-vote-survey.spec.ts`; shared metadata regressions live in
`delegator-signal-metadata.spec.ts`. No new route, migration or deployment is added.
