export type ToolErrorCode =
  | 'invalid_input'
  | 'not_found'
  | 'unavailable'
  | 'timeout'
  | 'malformed_response'
  | 'result_too_large'
  | 'not_opened';

const messages: Record<ToolErrorCode, string> = {
  invalid_input: 'The input is not valid.',
  not_found: 'Nothing was found for this input.',
  unavailable:
    '1694.io could not read this data right now. This does not mean that there is none.',
  timeout:
    '1694.io took too long to answer. This does not mean that there is no data.',
  malformed_response: '1694.io answered with data this tool cannot read.',
  result_too_large: 'The result is too long. Ask for less.',
  not_opened: 'The page was not opened.',
};

/** A read that failed in a way the agent should hear about. */
export class ToolError extends Error {
  override name = 'ToolError';

  constructor(
    readonly code: ToolErrorCode,
    readonly retryAfterSeconds?: number,
    message: string = messages[code],
  ) {
    super(
      retryAfterSeconds
        ? `${message} Try again in ${retryAfterSeconds} seconds.`
        : message,
    );
  }
}

/**
 * For a part of a result that may be missing: null when it cannot be read. The
 * result then has to say so.
 */
export const readOrNull = <Value>(
  read: Promise<Value>,
): Promise<Value | null> =>
  read.catch((error: unknown) => {
    if (error instanceof ToolError) return null;
    throw error;
  });
