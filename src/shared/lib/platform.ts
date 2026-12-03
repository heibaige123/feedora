type Platform = 'macos' | 'windows' | 'linux' | 'ios' | 'android';

export function detectPlatform(userAgent: string): Platform {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  if (/Android/i.test(userAgent)) return 'android';
  if (/Macintosh|Mac OS X/i.test(userAgent)) return 'macos';
  if (/Windows/i.test(userAgent)) return 'windows';
  return 'linux';
}

/** Desktop shells own the window chrome and the system tray; mobile has neither. */
export function isDesktop(platform: Platform): boolean {
  return platform === 'macos' || platform === 'windows' || platform === 'linux';
}
