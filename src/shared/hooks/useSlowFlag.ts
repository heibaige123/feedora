import { useEffect, useState } from 'react';

/**
 * True only after `value` has stayed true for `delayMs`.
 * Local work usually lands inside one frame; gating placeholders behind a delay
 * keeps a fast load from painting a skeleton that is gone before it is read.
 */
export function useSlowFlag(value: boolean, delayMs: number): boolean {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!value) {
      setSlow(false);
      return () => {};
    }
    const timer = window.setTimeout(() => setSlow(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return value && slow;
}
