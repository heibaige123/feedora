import type { LanguageFn } from 'highlight.js';
import hljs from 'highlight.js/lib/core';

import type { LanguageName } from './highlightLanguages';
import { resolveLanguage } from './highlightLanguages';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import python from 'highlight.js/lib/languages/python';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

export { resolveLanguage } from './highlightLanguages';

const LANGUAGES: Record<LanguageName, LanguageFn> = {
  bash,
  c,
  cpp,
  css,
  diff,
  dockerfile,
  go,
  java,
  javascript,
  json,
  markdown,
  python,
  ruby,
  rust,
  sql,
  swift,
  typescript,
  xml,
  yaml,
};

for (const [name, language] of Object.entries(LANGUAGES)) {
  hljs.registerLanguage(name, language);
}

const MAX_AUTO_DETECT_BYTES = 6_000;

export function highlightCode(code: string, language: string | null): string | null {
  const resolved = resolveLanguage(language);
  try {
    if (resolved) {
      return hljs.highlight(code, { language: resolved, ignoreIllegals: true }).value;
    }
    if (code.length > MAX_AUTO_DETECT_BYTES || code.trim().length < 20) {
      return null;
    }
    return hljs.highlightAuto(code).value;
  } catch {
    return null;
  }
}
