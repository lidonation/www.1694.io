type JsonSchema = object;

type Execute = (
  input: unknown,
  options?: { signal?: AbortSignal },
) => Promise<unknown>;

/** A tool in Chrome's origin trial (149 to 166). */
export type TrialTool = {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  annotations: { readOnlyHint: boolean; untrustedContentHint: boolean };
  execute: Execute;
};

/** A tool in the WebMCP draft, as of 23 December 2026. */
export type DraftTool = {
  name: string;
  naturalLanguageProperties: {
    description: string;
    inputSchema: JsonSchema;
    outputSchema: JsonSchema;
    annotations: {
      effectHint: 'none' | 'modifies';
      outputTrustHint: 'unknown' | 'untrusted';
    };
  };
  execute: Execute;
};

export type ToolHost<Tool> = {
  registerTool(tool: Tool, options: { signal: AbortSignal }): Promise<void>;
  /** Chrome 160 and later. */
  waitForToolsUntil?(registered: Promise<unknown>): void;
};

export type WebMcp =
  | { version: 'draft'; host: ToolHost<DraftTool> }
  | { version: 'trial'; host: ToolHost<TrialTool> };

declare global {
  interface Window {
    toolManager?: ToolHost<DraftTool>;
  }
  interface Document {
    modelContext?: ToolHost<TrialTool>;
  }
}

/** The browser's WebMCP, or null. A browser with both gets the newer one. */
export function findWebMcp(): WebMcp | null {
  if (window.toolManager) return { version: 'draft', host: window.toolManager };
  if (document.modelContext)
    return { version: 'trial', host: document.modelContext };
  return null;
}
