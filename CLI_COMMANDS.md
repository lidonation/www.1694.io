# CLI Commands for Kubernetes Deployment

Chain data is read at request time from the Cardano and Koios gateways; there are no sync jobs to trigger (`docs/specs/remove-chain-sync.md`).

## Database Operations

```bash
npm run migrate:up
npm run migrate:down
npm run migration:show
```

## Kubernetes Usage Examples

Migrations run from `backend`.

```bash
kubectl exec -it -n <namespace> deploy/www-1694-backend -- npm run migrate:up
```

## Notes

- `queue-backend` runs the app's own BullMQ jobs (wallet-link proofs, budget snapshots). Its dashboard is at `/queues`.
- Runtime images ship npm but not pnpm, so package scripts chain with `npm run`. Locally, `pnpm run <script>` runs the same scripts.
