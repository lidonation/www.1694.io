import { documentPublicEnv, documentPublicEnvScript } from '@/lib/publicEnv';
import { ServerInsertedScript } from './ServerInsertedScript';

/**
 * Emits the deployment's public settings into the document head (#735). It
 * runs before any app chunk, so `urls` reads the running pod's values instead
 * of whatever an immutable cached chunk was built or substituted with.
 * Prerendered pages carry the build placeholders here, which the entrypoint
 * fills in at container start like the rest of the server output.
 */
export function PublicEnvScript() {
  return (
    <ServerInsertedScript
      id="public-env"
      html={documentPublicEnvScript(documentPublicEnv())}
    />
  );
}
