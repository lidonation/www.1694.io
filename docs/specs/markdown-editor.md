# Markdown editor

Target: `dev`. Direction A ("Composer") of four prototypes, chosen by Darlington on 22 December 2026.

## Requirements

- **R1** Every field whose text is shown as Markdown gets a formatted view with a toolbar: notes, note responses, budget proposal comments, vote rationales (editor and vote dialog) and the three DRep profile statements (edit and registration).
- **R2** Opening a text never changes it. Saving changes nothing a reader would see. Text the formatted view cannot hold (HTML, strikethrough, checkboxes, footnotes, reference links) opens as Markdown instead.
- **R3** The field is a working text box until the formatted view loads, and stays one if it cannot load. Anyone can switch to Markdown and back.
- **R4** Drafts keep working. Proposal comments gain one, kept in the tab per account, proposal and thread until published.
- **R5** Links added from the toolbar must be `https://`. Rationales and profile statements keep the `http`, `ipfs` and `mailto` links already in a text, also when it is cut and pasted. Pictures come only from the site's own uploads and can be described.
- **R6** One tab stop for the toolbar, arrow keys inside it, named controls, light and dark themes, phone widths, six languages. Phones leave out the code, undo and redo buttons.

Fields shown as plain text stay plain text boxes: vote replies, survey answers, entity details, claims, disputes, checklist comments, feedback and signing data.

## How it works

`components/editor/MarkdownEditor.tsx` is the only component a form uses. It renders the ui-sdk `Textarea` and loads `RichTextEditor` (Tiptap 3, MIT) after mount. Markdown stays the stored format; no field changes what it sends.

`lib/richMarkdown.ts` converts with remark, the parser that already renders the text for readers. `markdownToDocument` returns `null` when writing the document back would give a different reading, which is what sends a text to the Markdown view. An address readers cannot open, such as an email in a note, is plain words in both views. Merged cells in a pasted table become empty cells. Tiptap's own Markdown package was not used: it dropped list spacing and turned HTML into formatting.

`reader` picks the display rules: `site` for `UserMarkdown`, `anchor` for rationales and profile statements, which allow more link types and show no pictures.

Forms are unit-tested through the text box (`src/tests/setup.ts` holds the formatted view back). `MarkdownEditor.test.tsx`, `richMarkdown.test.ts` and `cypress/dev/markdownEditor.cy.ts` (`pnpm test:markdown-editor-browser`) cover the formatted view.

## Left out

A list of earlier versions, and drafts for the rationale dialogs and profile registration, which had none before.
