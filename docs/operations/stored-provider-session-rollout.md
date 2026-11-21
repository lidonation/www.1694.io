# Stored provider session rollout

Release checklist for [the associated work item](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/357).
Run by a maintainer; opening or merging the MR does not perform these steps.

## Before deployment

- Confirm the destination environment and database. The MR targets `dev`; use the normal promotion process for the live environment. Check the actual image tags, not just the branch name.
- Review the restricted work item and coordinate the reset window. People must sign in to 1694.io and GovTool again.
- Identify any Preview databases holding saved provider rows and arrange the same sequence there. Review backup access and retention separately: this operation does not remove backups or revoke credentials at the upstream provider. Darlington owns the upstream follow-up.
- Do not put credential values, request bodies or header values in deployment evidence.

## Deploy, then reset (order is mandatory)

1. Deploy the backend and frontend through the normal human-approved deployment jobs. Do not run the reset as an init-container migration: migrations run before new pods serve, while old pods may still be serving.
2. Wait for the backend rollout to complete. Confirm **all** serving replicas use the intended new image and every old replica is stopped, including any old release reachable through the gateway. Do not reset while mixed backend versions serve traffic. If this cannot be established, stop here.
3. Confirm the new frontend is serving. Sign in again with a wallet and a login file; verify saving, reloading, refreshing and deleting a saved provider for the signed-in account, including an account without a claimed profile. Use test accounts; never copy token values into the work item.
4. Run the shipped SQL **once** on the application's database, using the deployment operator's approved connection:

   ```sh
   psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f backend/scripts/reset-stored-providers.sql
   ```

   The transaction deletes only `public.oauth`, including soft-deleted rows, and reports `reset_at` and `remaining`. It must show `remaining = 0`. The table lock serializes concurrent writes until commit. New sign-ins saved after commit are expected and must not be wiped again merely because the count later increases.
5. Record the environment, deployed image/commit, reset timestamp and zero count on the restricted work item. Confirm the statement committed successfully; retain the count output, not row data. If it failed, investigate before claiming completion.
6. In a tab with a formerly saved sign-in, reload and comment/vote. Confirm GovTool sign-in is requested without an error or retry loop, then save a new sign-in and repeat the action. Check an already-open tab too.

## Rollback and follow-through

- Never roll back to a backend version predating this change. Use a corrected forward release or stop traffic while repairing a deployment. Do not restore old provider rows from backup.
- A database reset cannot be undone by reverting code. People sign in to GovTool again.
- After the `dev` change is deployed, maintainers carry it forward into `release/2.0.0`; the frontend integration differs there and needs a separate review. That forward-port is not performed by this MR.
- This local implementation run neither deploys nor runs the reset against any remote environment.
