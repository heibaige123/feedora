import { useEffect, useLayoutEffect, useState } from 'react';

import { transformCodeBlocks } from './codeBlocks';
import type { ReaderOptions } from './codeBlocks';
import { stripImageLinks } from './imageLinks';
import { formatDateTime } from '@/shared/lib/format';
import { translate } from '@/shared/i18n/translate';
import type { Locale } from '@/shared/i18n/types';
import type { ArticleDetail } from '@/shared/api/bindings';

export type { ReaderOptions } from './codeBlocks';

interface ReaderTheme {
  background: string;
  dark: boolean;
}

function readTheme(): ReaderTheme {
  const computed = getComputedStyle(document.body).backgroundColor;
  const transparent = computed === 'rgba(0, 0, 0, 0)' || computed === 'transparent';
  const dark =
    document.documentElement.classList.contains('dark') ||
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  return {
    background: transparent ? (dark ? '#141416' : '#ffffff') : computed,
    dark,
  };
}

export function useReaderTheme(): ReaderTheme {
  const [theme, setTheme] = useState<ReaderTheme>(readTheme);

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setTheme(readTheme());
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return theme;
}

export function useBlobUrl(doc: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);

  // Layout effect: the iframe has to mount in the same commit as the document,
  // otherwise every article renders one painted frame of the body skeleton.
  useLayoutEffect(() => {
    if (!doc) {
      setUrl(null);
      return () => {};
    }
    const blob = new Blob([doc], { type: 'text/html' });
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [doc]);

  return url;
}

export function buildDocument(
  detail: ArticleDetail,
  theme: ReaderTheme,
  options: ReaderOptions,
  locale: Locale,
): string {
  const raw = stripImageLinks(detail.contentHtml ?? escapeHtml(detail.summary ?? ''));
  const bodyFg = theme.dark ? '#ececec' : '#1c1c1e';
  const bodyMuted = theme.dark ? '#a1a1a6' : '#66615a';
  const body = transformCodeBlocks(raw, options, locale, {
    bg: theme.background,
    fg: bodyFg,
    muted: bodyMuted,
  });
  const meta = [detail.author, detail.siteName ?? detail.feedTitle]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(' · ');
  const when = formatDateTime(detail.publishedAt ?? detail.firstSeenAt, locale);
  // The digest is extracted text, not generated prose: it sits above the body in
  // its own quiet block so it never reads as the article's own opening paragraph.
  // The star is the one clay mark in the reading column: it says "the app wrote
  // this", not the author.
  const digestLabel = translate(locale, 'reader.summary');
  const digestText = detail.digest?.text.trim() ?? '';
  const digest = digestText
    ? `<section class="digest">
    <p class="digest-label"><svg class="digest-mark" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.1l1.5 4.4 4.4 1.5-4.4 1.5L8 13.9 6.5 9.5 2.1 8l4.4-1.5z"/></svg>${escapeHtml(digestLabel)}</p>
    <p class="digest-text">${escapeHtml(digestText)}</p>
  </section>`
    : '';
  // blob: documents cannot resolve relative URLs, so pin the article URL as base.
  const base = detail.url ? `<base href="${escapeHtml(detail.url)}">` : '';
  const codeSurface = theme.dark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.05)';
  // The digest palette is the DESIGN ramp one step off the paper, with the clay
  // accent reserved for its label: the body document cannot read the CSS variables.
  const digestSurface = theme.dark ? '#221f1c' : '#f2eee7';
  const digestHairline = theme.dark ? 'rgba(236,232,225,.07)' : 'rgba(28,27,25,.07)';
  const digestInk = theme.dark ? '#d6d1c9' : '#3b3733';
  const digestAccent = theme.dark ? '#d99a63' : '#a55c2b';

  // The body iframe runs scripts so listeners attached from the parent can fire;
  // this directive is what keeps an article's own scripts from running.
  return `<!doctype html>
<html lang="${locale === 'zh' ? 'zh-CN' : 'en'}"><head><meta charset="utf-8">
${base}
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; img-src http: https: data:; media-src https:; style-src 'unsafe-inline'">
<style>
  :root { color-scheme: light dark; }
  html { -webkit-text-size-adjust: 100%; }
  /* The sheet wears no bar and no groove. The native scrollbar stays as a 6px
     transparent strip so it can still be dragged, and WebKit keeps no promise of
     repainting a ::-webkit-scrollbar-thumb when a class changes, so what you see
     is the .scroll-mark element: the host sizes and fades it per frame. */
  ::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
  ::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent; }
  ::-webkit-scrollbar-thumb { border-radius: 999px; background-color: transparent; }
  .scroll-mark {
    position: fixed; top: 0; right: 0; width: 6px; border-radius: 999px;
    background: rgba(127,127,127,.55); opacity: 0; pointer-events: none;
    transition: opacity .18s ease-out;
  }
  body {
    margin: 0; padding: 28px 32px 96px;
    font: 16px/1.8 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    color: ${bodyFg};
    background: ${theme.background};
    overflow-wrap: break-word;
  }
  .column { max-width: 44rem; margin: 0 auto; }
  h1.title { margin: 0; font-size: 26px; line-height: 1.35; letter-spacing: -0.01em; }
  p.meta { margin: 10px 0 30px; font-size: 12px; color: ${bodyMuted}; }
  /* One step off the paper, held by an inset hairline instead of a border so the
     block never changes size. The text is clamped: a run-on sentence in the source
     can be an entire paragraph, and the article itself is right below. */
  .digest {
    margin: 0 0 32px; padding: 13px 16px 14px; border-radius: 10px;
    background: ${digestSurface};
    box-shadow: inset 0 0 0 1px ${digestHairline};
  }
  .digest-label {
    display: flex; align-items: center; gap: 5px; margin: 0 0 7px;
    font-size: 10.5px; line-height: 1.4; font-weight: 600;
    letter-spacing: .09em; text-transform: uppercase; color: ${digestAccent};
  }
  .digest-mark { width: 12px; height: 12px; flex: none; fill: currentColor; }
  .digest-text {
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 8;
    overflow: hidden; margin: 0; font-size: 14.5px; line-height: 1.75; color: ${digestInk};
  }
  .body > :first-child { margin-top: 0; }
  .body p { margin: 1.1em 0; }
  .body img, .body video, .body iframe { max-width: 100%; height: auto; border-radius: 6px; }
  .body img { cursor: zoom-in; }
  .code {
    margin: 1.4em 0; border: 1px solid rgba(127,127,127,.28); border-radius: 8px; overflow: hidden;
    background: ${codeSurface};
  }
  .code-meta {
    display: flex; align-items: center; gap: 8px;
    padding: 3px 6px 3px 12px; font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
    color: ${bodyMuted};
    background: transparent;
    border-bottom: 1px solid rgba(127,127,127,.18);
    user-select: none;
  }
  .code-lang { letter-spacing: .04em; text-transform: uppercase; }
  /* The sandboxed iframe runs no scripts; the host delegates clicks (src/modules/reader/lib/readerCopy.ts). */
  .code-copy {
    margin-left: auto; display: inline-flex; align-items: center; gap: 4px;
    padding: 3px 6px; border: 0; border-radius: 5px; background: transparent;
    color: inherit; font: inherit; cursor: pointer; opacity: .9;
  }
  .code-copy:hover { background: rgba(127,127,127,.16); opacity: 1; }
  .code-copy:focus-visible { outline: 2px solid ${theme.dark ? '#7cb2ff' : '#0a66c2'}; outline-offset: 1px; }
  .code-copy svg { width: 14px; height: 14px; display: block; }
  .code-copy .icon-done { display: none; }
  .code-copy[data-copied='true'] { opacity: 1; color: ${theme.dark ? '#98c379' : '#3a7339'}; }
  .code-copy[data-copied='true'] .icon-copy { display: none; }
  .code-copy[data-copied='true'] .icon-done { display: block; }
  /* A diagram fits the column like any body image; the overlay is where a wide
     graph gets its own size. */
  .code-diagram { padding: 12px; text-align: center; }
  .code-diagram img { margin: 0 auto; }
  .body .code > pre { margin: 0; border-radius: 0; background: transparent; }
  /* Token colors are recomputed for AA contrast on the code surface. */
  .hljs-comment, .hljs-quote { color: ${theme.dark ? '#9aa0ab' : '#63636a'}; font-style: italic; }
  .hljs-keyword, .hljs-selector-tag, .hljs-literal, .hljs-doctag { color: ${theme.dark ? '#c678dd' : '#a626a4'}; }
  .hljs-string, .hljs-regexp, .hljs-addition, .hljs-attribute { color: ${theme.dark ? '#98c379' : '#3a7339'}; }
  .hljs-number, .hljs-symbol, .hljs-bullet, .hljs-link { color: ${theme.dark ? '#d19a66' : '#7d5500'}; }
  .hljs-title, .hljs-section, .hljs-name { color: ${theme.dark ? '#61afef' : '#2f5cc0'}; }
  .hljs-attr, .hljs-variable, .hljs-template-variable, .hljs-type, .hljs-selector-class { color: ${theme.dark ? '#e5c07b' : '#8a5f00'}; }
  .hljs-built_in, .hljs-class .hljs-title { color: ${theme.dark ? '#56b6c2' : '#046b94'}; }
  .hljs-deletion { color: ${theme.dark ? '#e06c75' : '#b3342a'}; }
  .hljs-emphasis { font-style: italic; }
  .hljs-strong { font-weight: 600; }
  .body pre {
    padding: 12px 14px; border-radius: 6px; font-size: 13px; line-height: 1.6;
    background: ${codeSurface};
    overflow-x: ${options.codeWrap ? 'visible' : 'auto'};
    white-space: ${options.codeWrap ? 'pre-wrap' : 'pre'};
    overflow-wrap: ${options.codeWrap ? 'anywhere' : 'normal'};
    word-break: ${options.codeWrap ? 'break-word' : 'normal'};
  }
  /* Inline code drops one step; pre code restores the block size. */
  .body code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: .9em;
    padding: .1em .32em;
    border-radius: 4px;
    background: ${codeSurface};
  }
  .body pre code { font-size: inherit; padding: 0; border-radius: 0; background: transparent; }
  .body blockquote { margin: 1.2em 0; padding-left: 14px; border-left: 3px solid rgba(127,127,127,.35); color: ${theme.dark ? '#b4b4b8' : '#555'}; }
  .body a {
    color: ${theme.dark ? '#7cb2ff' : '#0a66c2'};
    text-decoration: none;
    background-image: linear-gradient(currentColor, currentColor);
    background-repeat: no-repeat;
    background-position: 0 100%;
    background-size: 0% 1.5px;
    transition: background-size .18s ease-out;
  }
  .body a:hover { background-size: 100% 1.5px; }
  .body a[href]:not([href^='#'])::after {
    --external: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 17 17 7'/%3E%3Cpath d='M8 7h9v9'/%3E%3C/svg%3E");
    content: '';
    display: inline-block;
    width: .66em;
    height: .66em;
    margin-left: .12em;
    background-color: currentColor;
    -webkit-mask: var(--external) center / contain no-repeat;
    mask: var(--external) center / contain no-repeat;
    vertical-align: .34em;
    opacity: .85;
  }
  .body h2, .body h3, .body h4 { line-height: 1.4; margin: 1.6em 0 .6em; }
  .body figure { margin: 1.4em 0; }
  .body figcaption { font-size: 12px; color: ${theme.dark ? '#a1a1a6' : '#6b6b70'}; }
  .body table { border-collapse: collapse; width: 100%; font-size: 14px; display: block; overflow-x: auto; overscroll-behavior-x: contain; }
  .body th, .body td { border: 1px solid rgba(127,127,127,.3); padding: 6px 8px; text-align: left; }
</style></head>
<body><div class="column">
  <h1 class="title">${escapeHtml(detail.title)}</h1>
  <p class="meta">${escapeHtml(meta)}${meta ? ' · ' : ''}${escapeHtml(when)}</p>
  ${digest}
  <div class="body">${body}</div>
</div><div class="scroll-mark" aria-hidden></div></body></html>`;
}

function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
