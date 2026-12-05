import { openUrl } from '@tauri-apps/plugin-opener';

// Everything the app itself may hand to the system browser.
const WEB = /^https?:\/\//i;
// An article body keeps `mailto:` links (`AGENTS.md` §6), so its clicks are allowed
// one scheme more than the rest of the app.
const ARTICLE = /^(https?:\/\/|mailto:)/i;

async function handToSystem(url: string, allowed: RegExp): Promise<void> {
  if (!allowed.test(url)) return;
  try {
    await openUrl(url);
  } catch (cause) {
    console.warn('failed to open external url', cause);
  }
}

export async function openExternal(url: string): Promise<void> {
  await handToSystem(url, WEB);
}

/** A link the reader clicked inside an article body. */
export async function openArticleLink(url: string): Promise<void> {
  await handToSystem(url, ARTICLE);
}
