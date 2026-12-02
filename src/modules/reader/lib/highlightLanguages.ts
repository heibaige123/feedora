export const LANGUAGE_NAMES = [
  'bash',
  'c',
  'cpp',
  'css',
  'diff',
  'dockerfile',
  'go',
  'java',
  'javascript',
  'json',
  'markdown',
  'python',
  'ruby',
  'rust',
  'sql',
  'swift',
  'typescript',
  'xml',
  'yaml',
] as const;

export type LanguageName = (typeof LANGUAGE_NAMES)[number];

const CANONICAL = new Map<string, LanguageName>(LANGUAGE_NAMES.map((name) => [name, name]));

const ALIASES: Record<string, LanguageName> = {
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

export function resolveLanguage(raw: string | null): LanguageName | null {
  if (!raw) return null;
  const lowered = raw
    .trim()
    .toLowerCase()
    .replace(/^(language|lang|highlight-source)-/, '');
  const mapped = ALIASES[lowered] ?? lowered;
  return CANONICAL.get(mapped) ?? null;
}
