import type {
  ArticleDetail,
  ArticleRow,
  CategorySummary,
  FeedSummary,
  TagSummary,
} from '../../../src/shared/api/bindings';

export interface Fixtures {
  feeds: FeedSummary[];
  groups: CategorySummary[];
  tags: TagSummary[];
  articles: ArticleRow[];
  details: Record<string, ArticleDetail>;
  /** Reading positions written by `article_set_position`, keyed by article id. */
  positions?: Record<string, number>;
  icons?: Record<string, string>;
  template?: FeedSummary;
}

const ISO = '2026-12-01T00:00:00.000Z';

function feed(overrides: Partial<FeedSummary> & Pick<FeedSummary, 'id' | 'title'>): FeedSummary {
  return {
    url: `https://${overrides.id}.example.com/rss`,
    urlNormalized: `https://${overrides.id}.example.com/rss`,
    siteUrl: `https://${overrides.id}.example.com`,
    description: null,
    iconUrl: null,
    feedType: 'rss',
    categoryId: null,
    fetchIntervalMinutes: 60,
    etag: null,
    lastModified: null,
    lastFetchedAt: ISO,
    lastSuccessAt: ISO,
    lastStatus: 'ok',
    lastErrorMessage: null,
    consecutiveFailures: 0,
    nextFetchAt: null,
    unread: 0,
    tags: [],
    ...overrides,
  };
}

function article(
  overrides: Partial<ArticleRow> & Pick<ArticleRow, 'id' | 'title'>,
  index: number,
): ArticleRow {
  return {
    url: `https://a.example.com/${overrides.id}`,
    author: null,
    summary: `Summary of ${overrides.title}.`,
    imageUrl: null,
    siteName: 'Example site',
    publishedAt: new Date(Date.parse(ISO) - index * 3_600_000).toISOString(),
    firstSeenAt: ISO,
    isRead: false,
    isStarred: false,
    feedId: 'f1',
    feedTitle: 'Source One',
    ...overrides,
  };
}

export const feedTemplate: FeedSummary = feed({ id: 'template', title: 'template' });

export const baseFixtures: Fixtures = {
  feeds: [
    feed({ id: 'f1', title: 'Source One', unread: 2, tags: [{ id: 't1', name: 'Rust' }] }),
    feed({ id: 'f2', title: 'Source Two', unread: 1, categoryId: 'c1' }),
  ],
  groups: [{ id: 'c1', name: 'Tech', unread: 1, feedCount: 1 }],
  tags: [{ id: 't1', name: 'Rust', unread: 2, feedCount: 1 }],
  articles: [
    article({ id: 'a1', title: 'First post' }, 0),
    article({ id: 'a2', title: 'Second post', isStarred: true }, 1),
    article({ id: 'a3', title: 'Third post', feedId: 'f2', feedTitle: 'Source Two' }, 2),
  ],
  details: {},
};

baseFixtures.details.a1 = {
  ...baseFixtures.articles[0]!,
  contentHtml:
    '<p>Body paragraph used to verify the reader renders it.</p>' +
    '<pre><code class="language-go">type Foo struct{}\n\nfunc Baz() string {\n\treturn "baz"\n}\n</code></pre>',
  contentSource: 'feed',
  wordCount: 20,
  digest: null,
  bodyPending: false,
  excerptOnly: false,
  scrollRatio: 0,
};

export const PARAGRAPH =
  'A paragraph long enough to make the article scroll inside the reader pane. ';

// Twenty sections: long enough that every outline/progress case has room to scroll.
export const longBodyFixtures: Fixtures = {
  ...baseFixtures,
  details: {
    ...baseFixtures.details,
    a1: {
      ...baseFixtures.details['a1'],
      contentHtml: Array.from(
        { length: 20 },
        (_value, index) => `<h2>Section ${index + 1}</h2><p>${PARAGRAPH.repeat(6)}</p>`,
      ).join(''),
    },
  },
};

export function manyArticles(count: number): ArticleRow[] {
  return Array.from({ length: count }, (_, index) =>
    article({ id: `p${index}`, title: `Post ${index + 1}` }, index),
  );
}

export type { CategorySummary, FeedSummary, TagSummary };
