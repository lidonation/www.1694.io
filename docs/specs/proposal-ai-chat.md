# Proposal Q&A in the rationale editor

- Place “Ask about this proposal” immediately after “Draft with AI” in the writing stage. It opens a non-modal, viewport-aware overlay above the sidebar. A separate control opens the global `Modal` with `size="full"`; both views share the same transcript, unsent question, and in-flight request.
- Reuse the voter's OpenRouter connection and model preference. The panel links into the same provider approval flow, explains billing and what is sent, and retains a failed question for retry. Conversations are kept only in the open editor and reset when its proposal or voting identity changes.
- `POST /voting-center/actions/:action/rationale/chat` uses the same verified role, credential, and action eligibility checks as drafting. The server reads the proposal from the gateway and sends that record, the current question, and at most six prior question/answer pairs to the chosen provider. It does not send the editor draft or checklist. The answer is plain text, grounded in the proposal, and must distinguish missing information from facts without recommending a vote.

## Verification

- Test collapse and full-width expansion without losing a conversation or unsent input, and verify that follow-ups include prior turns.
- Test retry after an error, and that mismatched or ineligible voting identities never reach the provider.
- Test canonical proposal grounding, bounded input, and rejection of malformed model replies.
