import { describe, expect, it } from 'vitest';

import { detectPlatform } from '@/shared/lib/platform';

const UA = {
  macos: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)',
  windows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)',
  android:
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
} as const;

describe('detectPlatform', () => {
  it('detects the three desktop platforms', () => {
    expect(detectPlatform(UA.macos)).toBe('macos');
    expect(detectPlatform(UA.windows)).toBe('windows');
    expect(detectPlatform(UA.linux)).toBe('linux');
  });

  it('gives mobile precedence over desktop keywords', () => {
    expect(detectPlatform(UA.iphone)).toBe('ios');
    expect(detectPlatform(UA.ipad)).toBe('ios');
    expect(detectPlatform(UA.android)).toBe('android');
  });

  it('falls back to linux for unknown user agents (no title-bar inset)', () => {
    expect(detectPlatform('curl/8.7.1')).toBe('linux');
    expect(detectPlatform('')).toBe('linux');
  });
});
