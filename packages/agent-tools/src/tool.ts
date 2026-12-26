import type { z } from 'zod';
import { cutText, writtenLength, type cutTextSchema } from './fields';
import { joinUrl, type PublicFetcher } from './public-fetcher';
import { ToolError } from './tool-error';

/** Longest result an agent gets, as compact JSON. */
export const MAX_RESULT_CHARACTERS = 1500;

/** Characters left for text in a result that has everything else. */
export const roomIn = (result: unknown) =>
  MAX_RESULT_CHARACTERS - JSON.stringify(result).length;

/**
 * Longest account of what is wrong with an input. In Chrome's trial it is part
 * of a result, so it has to fit there with its quotes escaped.
 */
const MAX_INPUT_PROBLEM_CHARACTERS = 500;

type CutText = z.output<typeof cutTextSchema>;

/** A place in a result for `fillWithText` to fill. */
export const cutTextSlot = (): CutText => ({ text: '', cut: false });

/**
 * Shares the room a result has left between its long texts. What a short text
 * does not need goes to the longer ones.
 */
export function fillWithText<Result extends object>(
  result: Result,
  texts: readonly { slot: CutText; text: string }[],
): Result {
  let room = MAX_RESULT_CHARACTERS - JSON.stringify(result).length;
  const shortestFirst = texts.toSorted(
    (a, b) => writtenLength(a.text) - writtenLength(b.text),
  );
  for (const [index, { slot, text }] of shortestFirst.entries()) {
    const limit = Math.floor(room / (texts.length - index));
    Object.assign(slot, cutText(text, limit));
    room -= writtenLength(slot.text);
  }
  return result;
}

export type ProjectionContext<Input> = {
  input: Input;
  /** Canonical address of a page, from its path segments. */
  pageUrl(...path: string[]): string;
};

export type ToolDefinition<
  Input extends z.ZodObject = z.ZodObject,
  Output extends z.ZodObject = z.ZodObject,
  Raw = unknown,
> = {
  /** Public contract, like the description: renaming a tool breaks callers. */
  name: string;
  description: string;
  input: Input;
  output: Output;
  annotations: {
    /** False only for `open_page`, which changes the page the person sees. */
    readOnly: boolean;
    /** The result can hold text written by people outside the team. */
    untrustedContent: boolean;
  };
  read(input: z.output<Input>, fetcher: PublicFetcher): Promise<Raw>;
  /** Picks the result fields; a field missing from `output` is dropped. */
  project(
    raw: Raw,
    context: ProjectionContext<z.output<Input>>,
  ): z.input<Output>;
};

/** A tool of any input, output and response type. */
export type AgentTool = ToolDefinition;

export type ToolOutcome =
  | { status: 'ok'; result: Record<string, unknown> }
  | { status: 'not_found' }
  | {
      status: 'error';
      error: {
        code: ToolError['code'];
        message: string;
        retryAfterSeconds?: number;
      };
    };

export type RunToolContext = {
  /** Created for this call, with its abort signal. */
  fetcher: PublicFetcher;
  /** Absolute address of the site, with the page language. */
  siteUrl: string;
};

/**
 * Checks a tool's types against each other, then forgets them. The input
 * refuses unknown fields: a mistyped filter would otherwise be ignored, and the
 * unfiltered answer would look like the filtered one.
 */
export const defineTool = <
  Input extends z.ZodObject,
  Output extends z.ZodObject,
  Raw,
>(
  tool: ToolDefinition<Input, Output, Raw>,
): AgentTool =>
  ({ ...tool, input: tool.input.strict() }) as unknown as AgentTool;

function parseInput(tool: AgentTool, input: unknown) {
  const parsed = tool.input.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues = parsed.error.issues.map(
    ({ path, message }) => `${path.join('.') || 'input'}: ${message}`,
  );
  throw new ToolError(
    'invalid_input',
    undefined,
    cutText(issues.join('; '), MAX_INPUT_PROBLEM_CHARACTERS).text,
  );
}

/**
 * Runs one call. A cancelled call, or a bug in the tool, rejects; every other
 * failure is an outcome, so a failed read never looks like an empty result.
 */
export async function runTool(
  tool: AgentTool,
  input: unknown,
  { fetcher, siteUrl }: RunToolContext,
): Promise<ToolOutcome> {
  try {
    const parsed = parseInput(tool, input);
    const raw = await tool.read(parsed, fetcher);
    const projected = tool.project(raw, {
      input: parsed,
      pageUrl: (...path) => joinUrl(siteUrl, path, 'malformed_response'),
    });
    const output = tool.output.safeParse(projected);
    if (!output.success) throw new ToolError('malformed_response');
    const written = JSON.stringify(output.data);
    if (written.length > MAX_RESULT_CHARACTERS)
      throw new ToolError('result_too_large');
    // As written, so an optional field without a value is absent.
    return { status: 'ok', result: JSON.parse(written) };
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    const { code, message, retryAfterSeconds } = error;
    if (code === 'not_found') return { status: 'not_found' };
    return {
      status: 'error',
      error: {
        code,
        message,
        ...(retryAfterSeconds && { retryAfterSeconds }),
      },
    };
  }
}
