/* eslint-disable unicorn/consistent-function-scoping -- functions injected into the page must be self-contained */

type Params = Record<string, unknown>;

/**
 * Extends the fake backend with `article_get` and the summary commands. The detail
 * handler lives here rather than in the core backend because the digest is part of
 * its payload: `includeSummary` decides whether the fixture's digest is attached, so
 * a suite can prove the setting reaches Rust.
 */
export function installArticleBackend(): void {
  const handlers = window.__E2E__?.handlers;
  const state = window.__E2E__?.state;
  if (!handlers || !state) return;

  const str = (value: unknown): string => (typeof value === 'string' ? value : '');
  const flag = (value: unknown): boolean => value === true;
  const only = (value: Params, allowed: string[]): Params => {
    const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
    if (unknown.length > 0) throw `unknown args ${unknown.join(', ')}`;
    return value;
  };

  handlers['article_get'] = (args) => {
    only(args, ['articleId', 'includeSummary']);
    const id = str(args['articleId']);
    const cached = state.details[id];
    if (cached) return flag(args['includeSummary']) ? cached : { ...cached, digest: null };
    const row = state.articles.find((article) => article.id === id);
    if (!row) throw 'this article no longer exists';
    return {
      ...row,
      contentHtml: '<p>Body</p>',
      contentSource: 'feed',
      wordCount: 2,
      digest: null,
      bodyPending: false,
    };
  };

  // The real command spawns the fetch; the fake one only has to be accepted, so a
  // spec can assert which rows were warmed.
  handlers['articles_prefetch_bodies'] = (args) => {
    only(args, ['articleIds']);
    return null;
  };

  handlers['article_summary_regenerate'] = (args) => {
    const digest = state.details[str(args['articleId'])]?.digest;
    if (!digest) throw 'this article has no body to summarize yet';
    return digest;
  };
}
