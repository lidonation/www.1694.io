# User Markdown (#344)

The issue and UI/UX spec 08 §6.3 and criterion 19 define this contract. Budget proposal comments use the same rules (spec 09 §14.2).

- R1 — `UserMarkdown({ source: string })` renders paragraphs, line breaks, strong/emphasis, and ordered and unordered lists (including mixed nesting).
- R2 — User Markdown is projected to the supported subset and then sanitised against an explicit HTML allow-list. Unsupported syntax, including raw HTML, tables and embed markup, remains literal text. Existing stored source and newly supplied source follow the same path without rewriting the database.
- R3 — Rank heading depths used within each rendered text, including setext headings: shallowest is h4, next is h5, and the rest are h6.
- R4 — Only absolute HTTPS links are interactive. They show the complete destination on hover and focus, include a visible ↗ and a spoken new-tab warning, and use `_blank` with `noopener noreferrer nofollow ugc`.
- R5 — Notes (including the global feed), responses, proposal comments and the existing note/response editor Preview call the same renderer.
- R6 — `userMarkdownPlainText(source: string)` uses the same Markdown policy to produce text for excerpts, descriptions and dialogs, without markup for supported formatting or site-added link decoration.
- R7 — Only a guarded API upload tied to the current text may render inline. Legacy aliases must prove the same tie; Preview may use only its own guarded draft uploads. Until #343 provides a shared route contract and #342/#343 supply the per-text ties, image syntax stays literal and makes no request, including for legacy attachment URLs. Do not infer ownership from a filename, origin, note author or user text.
