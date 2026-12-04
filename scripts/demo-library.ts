/* eslint-disable max-lines -- invented demo content (feeds, seeds, one long article body), not logic */
// Demo library for the README screenshots. Invented subscriptions and articles, so the images show a
// believable reader without exposing anyone's real feeds.
import type {
  ArticleDetail,
  ArticleRow,
  CategorySummary,
  FeedSummary,
  TagSummary,
} from '../src/shared/api/bindings.ts';

export interface DemoLibrary {
  feeds: FeedSummary[];
  groups: CategorySummary[];
  tags: TagSummary[];
  articles: ArticleRow[];
  details: Record<string, ArticleDetail>;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function feed(
  overrides: Partial<FeedSummary> & Pick<FeedSummary, 'id' | 'title' | 'siteUrl'>,
): FeedSummary {
  return {
    url: `${overrides.siteUrl}/feed.xml`,
    urlNormalized: `${overrides.siteUrl}/feed.xml`,
    description: null,
    iconUrl: null,
    feedType: 'rss',
    categoryId: null,
    fetchIntervalMinutes: 60,
    etag: null,
    lastModified: null,
    lastFetchedAt: new Date().toISOString(),
    lastSuccessAt: new Date().toISOString(),
    lastStatus: 'ok',
    lastErrorMessage: null,
    consecutiveFailures: 0,
    nextFetchAt: null,
    unread: 0,
    tags: [],
    ...overrides,
  };
}

interface ArticleSeed {
  id: string;
  feedId: string;
  title: string;
  summary: string;
  author: string;
  ageMs: number;
  siteName: string;
  isRead?: boolean;
  isStarred?: boolean;
}

function article(seed: ArticleSeed, feeds: FeedSummary[]): ArticleRow {
  const source = feeds.find((row) => row.id === seed.feedId);
  const publishedAt = new Date(Date.now() - seed.ageMs).toISOString();
  return {
    id: seed.id,
    url: `${source?.siteUrl ?? 'https://example.com'}/posts/${seed.id}`,
    title: seed.title,
    author: seed.author,
    summary: seed.summary,
    imageUrl: null,
    siteName: seed.siteName,
    publishedAt,
    firstSeenAt: publishedAt,
    isRead: seed.isRead ?? false,
    isStarred: seed.isStarred ?? false,
    feedId: seed.feedId,
    feedTitle: source?.title ?? null,
  };
}

const FEEDS: FeedSummary[] = [
  feed({
    id: 'f-rust',
    title: 'Rust Blog',
    siteUrl: 'https://blog.rust-lang.org',
    categoryId: 'c-eng',
    tags: [{ id: 't-rust', name: 'Rust' }],
  }),
  feed({
    id: 'f-go',
    title: 'The Go Blog',
    siteUrl: 'https://go.dev/blog',
    categoryId: 'c-eng',
  }),
  feed({
    id: 'f-simon',
    title: "Simon Willison's Weblog",
    siteUrl: 'https://simonwillison.net',
    categoryId: 'c-eng',
    tags: [{ id: 't-ai', name: 'AI' }],
  }),
  feed({
    id: 'f-stratechery',
    title: 'Stratechery',
    siteUrl: 'https://stratechery.com',
    categoryId: 'c-ideas',
    tags: [{ id: 't-long', name: 'Longreads' }],
  }),
  feed({
    id: 'f-quanta',
    title: 'Quanta Magazine',
    siteUrl: 'https://www.quantamagazine.org',
    categoryId: 'c-ideas',
    tags: [{ id: 't-long', name: 'Longreads' }],
  }),
  feed({
    id: 'f-comeau',
    title: 'Josh W. Comeau',
    siteUrl: 'https://www.joshwcomeau.com',
    categoryId: 'c-design',
    tags: [{ id: 't-css', name: 'CSS' }],
  }),
  feed({
    id: 'f-css-tricks',
    title: 'CSS-Tricks',
    siteUrl: 'https://css-tricks.com',
    categoryId: 'c-design',
    tags: [{ id: 't-css', name: 'CSS' }],
  }),
];

const GROUPS: CategorySummary[] = [
  { id: 'c-eng', name: 'Engineering', unread: 0, feedCount: 3 },
  { id: 'c-ideas', name: 'Ideas', unread: 0, feedCount: 2 },
  { id: 'c-design', name: 'Design', unread: 0, feedCount: 2 },
];

const TAGS: TagSummary[] = [
  { id: 't-rust', name: 'Rust', unread: 0, feedCount: 1 },
  { id: 't-ai', name: 'AI', unread: 0, feedCount: 1 },
  { id: 't-long', name: 'Longreads', unread: 0, feedCount: 2 },
  { id: 't-css', name: 'CSS', unread: 0, feedCount: 2 },
];

const SEEDS: ArticleSeed[] = [
  {
    id: 'a-async',
    feedId: 'f-rust',
    title: 'Async Rust in 2026: less ceremony, same guarantees',
    summary:
      'The working group lands async fn in traits, simpler pinning, and a scheduler you can swap without rewriting your types.',
    author: 'Mara Ellison',
    ageMs: 2 * HOUR,
    siteName: 'Rust Blog',
    isStarred: true,
  },
  {
    id: 'a-evals',
    feedId: 'f-simon',
    title: 'Notes on running LLM evals on a laptop',
    summary:
      'Small models, small suites, and a spreadsheet: what actually caught regressions in the last six projects.',
    author: 'Simon Willison',
    ageMs: 4 * HOUR,
    siteName: "Simon Willison's Weblog",
  },
  {
    id: 'a-agg',
    feedId: 'f-stratechery',
    title: 'The aggregation theory of local-first software',
    summary:
      'Owning the data layer changes who controls the audience. A framework for the next decade of client apps.',
    author: 'Ben Thompson',
    ageMs: 6 * HOUR,
    siteName: 'Stratechery',
  },
  {
    id: 'a-go127',
    feedId: 'f-go',
    title: 'Go 1.27: a smaller runtime for small machines',
    summary:
      'The minimum-size build drops to 1.2 MB and cuts idle memory by a third. How the team got there.',
    author: 'The Go Team',
    ageMs: 9 * HOUR,
    siteName: 'The Go Blog',
  },
  {
    id: 'a-css',
    feedId: 'f-comeau',
    title: 'The CSS I reach for in every project',
    summary:
      'Ten declarations that quietly do the work: logical properties, container units, and one very good gradient.',
    author: 'Josh W. Comeau',
    ageMs: 20 * HOUR,
    siteName: 'Josh W. Comeau',
  },
  {
    id: 'a-hash',
    feedId: 'f-quanta',
    title: 'The hidden cost of a perfect hash',
    summary:
      'Mathematicians thought the problem was settled in 1999. A new lower bound says otherwise.',
    author: 'Charlie Wood',
    ageMs: 1 * DAY + 3 * HOUR,
    siteName: 'Quanta Magazine',
  },
  {
    id: 'a-cargo',
    feedId: 'f-rust',
    title: 'Making cargo test 30% faster',
    summary:
      'Link less, cache more: the changes that shipped in Cargo 1.91, and the profiling that found them.',
    author: 'Rust Cargo Team',
    ageMs: 1 * DAY + 8 * HOUR,
    siteName: 'Rust Blog',
    isRead: true,
  },
  {
    id: 'a-sqlite',
    feedId: 'f-simon',
    title: 'sqlite-utils 4.0',
    summary:
      'A new CLI entry point, typed rows, and a quiet removal of the magic. Notes on the release and its migrations.',
    author: 'Simon Willison',
    ageMs: 2 * DAY,
    siteName: "Simon Willison's Weblog",
    isRead: true,
  },
  {
    id: 'a-logs',
    feedId: 'f-go',
    title: 'Structured logging without the allocations',
    summary:
      'slog handlers that write JSON at 1.4 GB/s: what the compiler can elide, and what it cannot.',
    author: 'The Go Team',
    ageMs: 2 * DAY + 5 * HOUR,
    siteName: 'The Go Blog',
    isRead: true,
  },
  {
    id: 'a-slimemold',
    feedId: 'f-quanta',
    title: 'How slime molds solve mazes, revisited',
    summary:
      'A 2010 experiment became a metaphor for intelligence. A careful replication finds something stranger.',
    author: 'Yasemin Saplakoglu',
    ageMs: 3 * DAY,
    siteName: 'Quanta Magazine',
    isRead: true,
  },
  {
    id: 'a-queries',
    feedId: 'f-css-tricks',
    title: 'Container queries are finally boring',
    summary:
      'The last browser gap closed this spring. Patterns that used to need JavaScript, and the ones that still do.',
    author: 'Geoff Graham',
    ageMs: 3 * DAY + 6 * HOUR,
    siteName: 'CSS-Tricks',
  },
  {
    id: 'a-onddevice',
    feedId: 'f-stratechery',
    title: 'What on-device models change about distribution',
    summary:
      'When inference is free at the edge, the moat moves from compute to context. Three scenarios.',
    author: 'Ben Thompson',
    ageMs: 4 * DAY,
    siteName: 'Stratechery',
    isRead: true,
  },
  {
    id: 'a-height',
    feedId: 'f-comeau',
    title: 'A better way to animate height',
    summary: 'interpolate-size and calc-size() make the old grid-template-rows trick obsolete.',
    author: 'Josh W. Comeau',
    ageMs: 5 * DAY,
    siteName: 'Josh W. Comeau',
    isRead: true,
  },
  {
    id: 'a-generics',
    feedId: 'f-go',
    title: 'Generics, three years in',
    summary:
      'What the ecosystem actually built with type parameters, and the patterns that still read badly.',
    author: 'The Go Team',
    ageMs: 6 * DAY,
    siteName: 'The Go Blog',
  },
];

const ASYNC_BODY = `
<p>Two years ago, writing an async trait method meant a macro, a boxed future, and a
cryptic note in the documentation. This release closes that gap: <code>async fn</code>
in traits is stable, and the compiler picks a representation for you.</p>

<h2>The idea in one sentence</h2>
<p>An <code>async fn</code> in a trait is now just an <code>async fn</code>. If you need
<code>Send</code> bounds you can ask for them with <code>trait_variant</code>; if you need
object safety you reach for <code>dyn</code> explicitly, the same way you always have.</p>

<blockquote>
  <p>We did not add a new concept to the language. We removed a workaround that had
  been standing in for one.</p>
</blockquote>

<h2>What changed</h2>
<ul>
  <li><strong>Traits:</strong> <code>async fn</code> and <code>-> impl Trait</code> are
  stable in traits, including default methods.</li>
  <li><strong>Pinning:</strong> <code>Pin::new_unchecked</code> is no longer needed in
  the common case; the <code>pin!</code> macro handles projection.</li>
  <li><strong>Scheduling:</strong> the new <code>RuntimeBuilder</code> trait lets a
  library accept any executor without naming one.</li>
</ul>

<h2>A small example</h2>
<pre><code class="language-rust">trait Fetcher {
    async fn fetch(&amp;self, url: &amp;Url) -&gt; Result&lt;Bytes, FetchError&gt;;
}

async fn refresh_all&lt;F: Fetcher&gt;(feed: &amp;F, urls: &amp;[Url]) -&gt; usize {
    let pending = urls.iter().map(|url| feed.fetch(url));
    futures::future::join_all(pending).await.len()
}</code></pre>

<p>No boxing, no <code>+ Send</code> guesses, and a 40% drop in the size of the generated
future for the common case. The full rationale lives in
<a href="https://blog.rust-lang.org/">the release notes</a>.</p>

<h2>What it costs</h2>
<p>Compile time is the honest answer. Trait methods that used to monomorphise once now
carry an opaque return type, and the compiler spends a little longer reasoning about
them. On the workloads the team measured, the median crate in the ecosystem builds 3%
slower, and the worst case — a large trait with a dozen async methods — was 11%.</p>

<p>That trade is worth it. The alternative was another year of everyone writing the same
thirty-line macro in every crate that needed it.</p>

<h2>What is next</h2>
<p>Two follow-ups are already scheduled: async closures with stable borrowing rules, and
a diagnostic that points at the exact <code>.await</code> responsible for a missing
<code>Send</code> bound. Until then, the working group is collecting migration reports in
the <a href="https://blog.rust-lang.org/">tracking issue</a>.</p>
`;

export function demoLibrary(): DemoLibrary {
  const articles = SEEDS.map((seed) => article(seed, FEEDS));
  const hero = articles.at(0);
  if (!hero) throw new Error('demo library needs at least one article');
  return {
    feeds: structuredClone(FEEDS),
    groups: structuredClone(GROUPS),
    tags: structuredClone(TAGS),
    articles,
    details: {
      [hero.id]: {
        ...hero,
        contentHtml: ASYNC_BODY.trim(),
        contentSource: 'feed',
        digest: {
          text: 'Compile time is the honest answer. On the workloads the team measured, the median crate in the ecosystem builds 3% slower, and the worst case — a large trait with a dozen async methods — was 11%.',
          sentences: [
            'Compile time is the honest answer.',
            'On the workloads the team measured, the median crate in the ecosystem builds 3% slower, and the worst case — a large trait with a dozen async methods — was 11%.',
          ],
          language: 'en',
          sentenceCount: 18,
          summarySentenceCount: 2,
          algorithm: 'textrank-v1',
          processingTimeMs: 6,
        },
        wordCount: 640,
        bodyPending: false,
        excerptOnly: false,
        scrollRatio: 0,
      },
    },
  };
}
