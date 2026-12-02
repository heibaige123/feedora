import type { AppError, AppErrorCode } from '@/bindings';

export function toAppError(error: unknown): AppError {
  if (isAppError(error)) {
    return error;
  }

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

function isAppError(value: unknown): value is AppError {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return (
    'code' in value &&
    typeof value.code === 'string' &&
    isErrorCode(value.code) &&
    'userMessage' in value &&
    typeof value.userMessage === 'string'
  );
}

const ERROR_CODES: readonly AppErrorCode[] = [
  'invalid_input',
  'not_found',
  'conflict',
  'network',
  'parse',
  'database',
  'io',
  'internal',
];

function isErrorCode(value: string): value is AppErrorCode {
  return (ERROR_CODES as readonly string[]).includes(value);
}
