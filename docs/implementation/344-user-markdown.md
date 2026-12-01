# User Markdown (#344)

The issue and UI/UX spec 08 §6.3 and criterion 19 define this contract. Budget proposal comments use the same rules (spec 09 §14.2).

- R1 — `UserMarkdown({ source: string })` renders paragraphs, line breaks, strong/emphasis, and ordered and unordered lists (including mixed nesting).
- R2 — User Markdown is projected to the supported subset and then sanitised against an explicit HTML allow-list. Unsupported syntax, including raw HTML, tables and embed markup, remains literal text. Existing stored source and newly supplied source follow the same path without rewriting the database.
- R3 — Rank heading depths used within each rendered text, including setext headings: shallowest is h4, next is h5, and the rest are h6.
- R4 — Only absolute HTTPS links are interactive. They show the complete destination on hover and focus, include a visible ↗ and a spoken new-tab warning, and use `_blank` with `noopener noreferrer nofollow ugc`.
- R5 — Notes (including the global feed), responses, proposal comments and the existing note/response editor Preview call the same renderer.
- R6 — `userMarkdownPlainText(source: string)` uses the same Markdown policy to produce text for excerpts, descriptions and dialogs, without markup for supported formatting or site-added link decoration.
- R7 — `UserMarkdown` and `userMarkdownPlainText` accept an optional `uploads` argument containing only the guarded `UploadReceipt`s for that text. Preview accepts only receipts returned for uploads made in its own editor instance. The renderer resolves the shared #343 API path against the configured HTTPS API origin and checks membership in the supplied image receipts; it never looks up a URL or receipt. Missing, malformed and foreign receipts fail closed.

The dependency-free contract file is taken unchanged from the draft #343 implementation (!753, `34b78e67`), following the existing backend-to-frontend contract import pattern. The remaining #343 backend work must land separately. Its receipts do not distinguish a legacy alias from a new file with the same display name. Legacy addresses therefore stay literal until the API returns a verified alias for the tied upload; the renderer does not infer a tie from a filename.
