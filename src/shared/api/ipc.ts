import { z } from 'zod';

import type { AppError } from './bindings';

// The Rust side serialises `AppError { code, user_message }` and nothing else, so a
// payload outside this shape is a bug in the transport, not an error to display.
const appError = z.object({
  code: z.enum([
    'invalid_input',
    'not_found',
    'conflict',
    'network',
    'parse',
    'database',
    'io',
    'internal',
  ]),
  userMessage: z.string(),
});

export function toAppError(error: unknown): AppError {
  if (isAppError(error)) return error;

  console.warn('[ipc] unrecognized error payload', error);

  if (typeof error === 'string') {
    return {
      code: 'internal',
      userMessage: error.includes('not found')
        ? `Command missing on the Rust side (${error}). Restart \`pnpm dev\` so it recompiles.`
        : error.slice(0, 200),
    };
  }

  return { code: 'internal', userMessage: 'Something went wrong' };
}

// A predicate rather than a parse: the caller keeps the exact object the transport
// handed over, and only the shape is questioned.
function isAppError(value: unknown): value is AppError {
  return appError.safeParse(value).success;
}
