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

  // Reading positions are written by the scrolling reader and read back by the next
  // `article_get`, so a spec can prove the place survives j/k and a reload.
  const positions = (state.positions ??= {});
  handlers['article_set_position'] = (args) => {
    only(args, ['articleId', 'ratio']);
    const ratio = args['ratio'];
    positions[str(args['articleId'])] = typeof ratio === 'number' ? ratio : 0;
    return null;
  };

  handlers['article_get'] = (args) => {
    only(args, ['articleId', 'includeSummary']);
    const id = str(args['articleId']);
    const scrollRatio = positions[id] ?? 0;
    const cached = state.details[id];
    if (cached) {
      const detail = flag(args['includeSummary']) ? cached : { ...cached, digest: null };
      return { ...detail, scrollRatio };
    }
    const row = state.articles.find((article) => article.id === id);
    if (!row) throw 'this article no longer exists';
    return {
      ...row,
      contentHtml: '<p>Body</p>',
      contentSource: 'feed',
      wordCount: 2,
      digest: null,
      bodyPending: false,
      excerptOnly: false,
      scrollRatio,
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
