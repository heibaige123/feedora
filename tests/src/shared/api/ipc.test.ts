import { describe, expect, it, vi } from 'vitest';

import { toAppError } from '@/shared/api/ipc';

describe('toAppError', () => {
  it('passes a well-formed AppError through untouched', () => {
    const error = { code: 'network', userMessage: 'Network unreachable' } as const;
    expect(toAppError(error)).toBe(error);
  });

  it('keeps the message of a raw string rejection', () => {
    const result = toAppError('Command feeds_list not found');
    expect(result.code).toBe('internal');
    expect(result.userMessage).toContain('feeds_list');
  });

  it('falls back to a generic message for unknown shapes', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(toAppError({ nope: 1 }).code).toBe('internal');
    expect(toAppError({ code: 'boom', userMessage: 'x' }).userMessage).toBe('Something went wrong');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
