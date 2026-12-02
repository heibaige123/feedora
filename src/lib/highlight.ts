import hljs from 'highlight.js/lib/core';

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

const LANGUAGES = {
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
} as const;

for (const [name, language] of Object.entries(LANGUAGES)) {
  hljs.registerLanguage(name, language);
}

const ALIASES: Record<string, keyof typeof LANGUAGES> = {
  ts: 'typescript',
  tsx: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
  py: 'python',
  rb: 'ruby',
  yml: 'yaml',
  html: 'xml',
  xhtml: 'xml',
  svg: 'xml',
  toml: 'yaml',
  ini: 'yaml',
  'c++': 'cpp',
  cs: 'c',
  md: 'markdown',
  dockerfile: 'dockerfile',
  docker: 'dockerfile',
};

const MAX_AUTO_DETECT_BYTES = 6_000;

export function resolveLanguage(raw: string | null): string | null {
  if (!raw) return null;
  const lowered = raw
    .trim()
    .toLowerCase()
    .replace(/^(language|lang|highlight-source)-/, '');
  const mapped = ALIASES[lowered] ?? lowered;
  return mapped in LANGUAGES ? mapped : null;
}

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
