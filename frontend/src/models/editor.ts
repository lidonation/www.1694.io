/** Optional markdown insertion boundary; independent of any editor vendor. */
export interface MarkdownEditorHandle {
  insertMarkdown(markdown: string): void;
  focus(
    callback?: () => void,
    options?: { defaultSelection?: 'rootStart' | 'rootEnd' },
  ): void;
}
