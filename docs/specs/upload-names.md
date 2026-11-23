# Store uploads under generated names

Target: `dev`. Scope: the existing attachment upload and download routes.

## Contract

- **R1:** Each stored upload uses 16 cryptographically random bytes encoded as 32
  lowercase hexadecimal characters. Append the original extension, lowercased,
  only when it is a dot followed by ASCII letters or digits. Otherwise omit it.
- **R2:** The upload response is exactly `{ name, attachmentType }`.
- **R3:** Every upload creates its own row. A failed save propagates its error;
  the upload does not look up another row.
- **R4:** Any operational data work is handled separately after the fixed backend
  is serving. No schema or stored-data migration is part of this change.
- **R5:** Keep routes, schema, session requirements, upload type rules and upload
  size rules unchanged. IPFS routes are outside this change.
- **R6:** Downloads map the stored type label to a standard media type, retaining
  inline disposition and the existing missing-file response. Downloads disable
  MIME sniffing. SVG responses use a sandboxed content security policy that blocks
  scripts and external resources while allowing inline styles and data images.
- **R7:** Keep the editor's existing use of the upload response's `name` field.
  Verify PNG and PDF upload/download round trips locally; editor, preview and
  published-note smoke checks remain part of the manual rollout.

## Tests

`backend/src/attachment/attachment.service.spec.ts` covers name shape, extension
handling, response fields, independent saves and save errors.

`backend/test/attachments.e2e-spec.ts` exercises the real controller, multipart
interceptor, service and repository against a disposable PostgreSQL schema.
It uploads PNG and PDF files twice under the same client filename, reads both
returned names, checks bytes and media types, checks the response fields and
checks that only the generated names address the new rows. It also checks SVG
sandbox headers without changing uploaded bytes; PNG/PDF are not sandboxed.

Run with a **disposable** database, never application data:

```sh
cd backend
yarn jest attachment.service --maxWorkers=6
ATTACHMENT_TEST_DB_URL=postgres://... yarn test:e2e attachments --maxWorkers=6
```

The HTTP suite creates and drops only its own process-scoped schema. It needs no
wallet, live chain, IPFS provider or shared application stack. Browser smoke
checks still use the unchanged editor and renderers on a configured local stack
or Preview. No remote environment is changed by the tests.

For the SVG download regression, open an uploaded SVG containing a script in a
local browser and confirm the script cannot run. Also display that URL in an
`img` element and confirm the image renders. The policy intentionally disallows
external SVG resources; inline styles and embedded data images remain allowed.
