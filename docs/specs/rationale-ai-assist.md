# Rationale help with the voter's own AI account

## Goal

A voter drafting a rationale in the Voting Center can ask an AI model for a neutral summary of the action and for answers to the Constitution checklist. The voter connects their own AI provider account, and that account pays for every request. 1694.io holds no AI key of its own and pays for no AI usage.

OpenRouter is the first provider. Others (for example Sign in with ChatGPT, once OpenAI approves 1694.io as a hosted app) plug in as further providers without changing the rationale flow.

## Design

| Piece | Where | Role |
| --- | --- | --- |
| `AiProvider` | `backend/src/ai/ai-provider.ts` | The contract each provider implements: approval URL, code exchange, one completion billed to the voter's key. |
| `OpenRouterProvider` | `backend/src/ai/openrouter.provider.ts` | OAuth PKCE (S256) with `state`; completions with a strict JSON schema. Model from `OPENROUTER_MODEL` (default `anthropic/claude-sonnet-5.5`). |
| `AiProviderFactory` | `backend/src/ai/ai-provider.factory.ts` | The only place that maps a provider ID to its class. |
| `AiConnectionStore` | `backend/src/ai/ai-connection.store.ts` | One key per voter role, credential and provider, sealed with AES-256-GCM under `AI_CONNECTION_ENCRYPTION_KEY` and bound to its owner. Without that key the feature is off. |
| `RationaleAssistService` | `backend/src/voting-center/rationale-assist.service.ts` | Reads the action from the gateway and only the Constitution sections the checklist cites, asks the provider, and keeps only answers to the questions asked. |
| `RationaleAssist` | `frontend/src/components/votingCenter/RationaleAssist.tsx` | The panel on the rationale draft: connect, generate, insert the summary, disconnect. |

## Rules

- The key is exchanged and kept on the server; the browser never receives it. The approval code returns only to a page on one of `AUTH_ALLOWED_ORIGINS`, and only with the matching `state` and PKCE verifier.
- Every endpoint requires the draft credential and a matching verified Voting Center session for the role. The callback uses the credential saved at approval start, not a newly selected wallet. Drafting needs the same eligibility as publishing: the action is open to that DRep or committee member.
- The action's text is sent as data, never as instructions. The reply must follow the schema; answers to questions that were not asked are dropped, and comments are cut to the checklist's 200-character limit.
- Suggestions fill only checklist questions the voter has not answered or commented on. The summary goes into the rationale only when the voter chooses Insert. Nothing is published without the voter's own review.
- A provider refusing the key (revoked or expired) forgets the stored key, so the voter reconnects.
- When the provider explains a failure (for example OpenRouter's `error.message` on a `402`), the refusal carries it as `detail`, cut to 300 characters, and the panel shows it under our own message so the voter can fix their account.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/voting-center/ai/connections?role=…&credential=…` | Whether the feature is on and which providers are connected. |
| POST | `/voting-center/ai/:provider/authorize` | The provider's approval URL for a callback on this site. |
| POST | `/voting-center/ai/:provider/connect` | Exchange the code and verifier for the voter's key. |
| DELETE | `/voting-center/ai/:provider/connection?role=…&credential=…` | Forget the voter's key. |
| POST | `/voting-center/actions/:action/rationale/assist` | Draft a summary and checklist answers. |

## Go-live

Set `AI_CONNECTION_ENCRYPTION_KEY` (`openssl rand -hex 32`) in each environment's backend secret. The `ai_provider_connection` table comes from the migration that runs on deploy.
