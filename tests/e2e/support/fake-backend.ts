/* eslint-disable unicorn/consistent-function-scoping -- functions injected into the page must be self-contained */

import type { CategorySummary, FeedSummary, Fixtures, TagSummary } from './fixtures';

type Params = Record<string, unknown>;

export function installFakeBackend(state: Fixtures): void {
  const str = (value: unknown): string => (typeof value === 'string' ? value : '');
  const flag = (value: unknown): boolean => value === true;
  const num = (value: unknown): number | null => (typeof value === 'number' ? value : null);
  const strList = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  const shape = (value: unknown): Params => {
    if (typeof value !== 'object' || value === null) return {};
    const out: Params = {};
    for (const [key, item] of Object.entries(value)) out[key] = item;
    return out;
  };

  const opened: string[] = [];
  const calls: { cmd: string; args: Params }[] = [];
  let nextHandler = 1;
  let nextId = 100;

  const counts = () => {
    const perFeed = new Map<string, number>();
    for (const row of state.articles) {
      if (row.isRead || !row.feedId) continue;
      perFeed.set(row.feedId, (perFeed.get(row.feedId) ?? 0) + 1);
    }
    return {
      unread: state.articles.filter((row) => !row.isRead).length,
      starred: state.articles.filter((row) => row.isStarred).length,
      total: state.articles.length,
      perFeed: [...perFeed].map(([feedId, unread]) => ({ feedId, unread })),
    };
  };

  const syncUnread = () => {
    const live = counts();
    const unreadOf = (feedIds: string[]) =>
      feedIds.reduce(
        (sum, id) => sum + (live.perFeed.find((row) => row.feedId === id)?.unread ?? 0),
        0,
      );

    for (const feed of state.feeds) feed.unread = unreadOf([feed.id]);
    for (const group of state.groups) {
      const ids = state.feeds.filter((feed) => feed.categoryId === group.id).map((f) => f.id);
      group.unread = unreadOf(ids);
      group.feedCount = ids.length;
    }
    for (const tag of state.tags) {
      const ids = state.feeds
        .filter((feed) => feed.tags.some((item) => item.id === tag.id))
        .map((feed) => feed.id);
      tag.unread = unreadOf(ids);
      tag.feedCount = ids.length;
    }
  };

  const listArticles = (query: Params) => {
    const categoryId = str(query['categoryId']);
    const tagId = str(query['tagId']);
    const feedId = str(query['feedId']);
    const view = str(query['view']);
    const ungrouped = query['ungrouped'] === true;

    const scoped = categoryId
      ? state.feeds.filter((feed) => feed.categoryId === categoryId).map((feed) => feed.id)
      : tagId
        ? state.feeds
            .filter((feed) => feed.tags.some((tag) => tag.id === tagId))
            .map((feed) => feed.id)
        : null;

    const items = state.articles.filter((row) => {
      if (view === 'unread' && row.isRead) return false;
      if (view === 'starred' && !row.isStarred) return false;
      if (feedId && row.feedId !== feedId) return false;
      if (ungrouped) {
        const feed = state.feeds.find((item) => item.id === row.feedId);
        if (!feed || feed.categoryId !== null) return false;
      }
      if (scoped && (!row.feedId || !scoped.includes(row.feedId))) return false;
      return true;
    });
    const offset = num(query['offset']) ?? 0;
    const limit = num(query['limit']) ?? 100;
    return { items: items.slice(offset, offset + limit), counts: counts() };
  };

  const patchFeed = (args: Params, apply: (feed: FeedSummary) => void) => {
    const feed = state.feeds.find((row) => row.id === str(args['feedId']));
    if (feed) apply(feed);
    return null;
  };
  const patchGroup = (args: Params, apply: (group: CategorySummary) => void) => {
    const group = state.groups.find((row) => row.id === str(args['groupId']));
    if (group) apply(group);
    return null;
  };
  const patchTag = (args: Params, apply: (tag: TagSummary) => void) => {
    const tag = state.tags.find((row) => row.id === str(args['tagId']));
    if (tag) apply(tag);
    return null;
  };

  const syncFeedTags = (names: string[]): TagSummary[] =>
    names.map((name, index) => {
      const existing = state.tags.find((tag) => tag.name.toLowerCase() === name.toLowerCase());
      if (existing) return existing;
      const created: TagSummary = { id: `t${nextId + index}`, name, unread: 0, feedCount: 0 };
      state.tags.push(created);
      return created;
    });

  const refreshResult = (feedId: string) => ({
    feedId,
    status: 'ok',
    newArticles: 0,
    totalEntries: 0,
    durationMs: 1,
    errorMessage: null,
  });

  const handlers: Record<string, (args: Params) => unknown> = {
    app_info: () => ({
      name: 'Feedora',
      version: '0.1.0',
      tauriVersion: '2.13.0',
      os: 'macos',
      arch: 'aarch64',
      dbPath: '/tmp/feedora-e2e/feedora.db',
      schemaVersion: 3,
    }),

    feeds_list: () => {
      syncUnread();
      return state.feeds;
    },
    feeds_discover: (args) => {
      const url = str(args['url']);
      return { normalizedUrl: url, candidates: [{ title: 'Example feed', url, kind: 'rss' }] };
    },
    feeds_add: (args) => {
      const url = str(args['url']);
      const template = state.feeds[0] ?? state.template;
      if (!template) throw 'fixtures has no template; feeds_add cannot create the first feed';
      const feed = { ...template, id: `f${nextId}`, title: `New feed ${nextId}`, url, tags: [] };
      nextId += 1;
      state.feeds.push(feed);
      const broken = url.includes('broken');
      return {
        feed,
        alreadyExisted: false,
        newArticles: broken ? 0 : 3,
        warning: broken ? 'Fetch failed with status 404' : null,
      };
    },
    feeds_refresh: (args) => refreshResult(str(args['feedId'])),
    feeds_refresh_all: () => state.feeds.map((feed) => refreshResult(feed.id)),
    feeds_remove: (args) => {
      state.feeds = state.feeds.filter((feed) => feed.id !== str(args['feedId']));
      return null;
    },
    feeds_set_paused: (args) => patchFeed(args, (feed) => (feed.isPaused = flag(args['paused']))),
    feeds_icon: (args) => state.icons?.[str(args['feedId'])] ?? null,
    feeds_set_group: (args) =>
      patchFeed(args, (feed) => (feed.categoryId = str(args['groupId']) || null)),
    feeds_reorder: () => null,

    groups_list: () => {
      syncUnread();
      return state.groups;
    },
    groups_create: (args) => {
      const group: CategorySummary = {
        id: `c${nextId}`,
        name: str(args['name']),
        unread: 0,
        feedCount: 0,
      };
      nextId += 1;
      state.groups.push(group);
      return group;
    },
    groups_rename: (args) => patchGroup(args, (group) => (group.name = str(args['name']))),
    groups_remove: (args) => {
      const groupId = str(args['groupId']);
      state.groups = state.groups.filter((group) => group.id !== groupId);
      for (const feed of state.feeds) if (feed.categoryId === groupId) feed.categoryId = null;
      return null;
    },
    groups_reorder: () => null,

    tags_list: () => {
      syncUnread();
      return state.tags;
    },
    feeds_set_tags: (args) =>
      patchFeed(args, (feed) => {
        feed.tags = syncFeedTags(strList(args['tags'])).map((tag) => ({
          id: tag.id,
          name: tag.name,
        }));
      }),
    tags_rename: (args) => patchTag(args, (tag) => (tag.name = str(args['name']))),
    tags_remove: (args) => {
      state.tags = state.tags.filter((tag) => tag.id !== str(args['tagId']));
      return null;
    },

    articles_list: (args) => listArticles(shape(args['query'])),
    article_get: (args) => {
      const id = str(args['articleId']);
      const cached = state.details[id];
      if (cached) return cached;
      const row = state.articles.find((article) => article.id === id);
      if (!row) throw 'this article no longer exists';
      return { ...row, contentHtml: '<p>Body</p>', contentSource: 'feed', wordCount: 2 };
    },
    article_set_read: (args) => {
      const row = state.articles.find((article) => article.id === str(args['articleId']));
      if (row) row.isRead = flag(args['read']);
      return null;
    },
    article_set_starred: (args) => {
      const row = state.articles.find((article) => article.id === str(args['articleId']));
      if (row) row.isStarred = flag(args['starred']);
      return null;
    },
    articles_mark_all_read: (args) => {
      const feedId = str(args['feedId']);
      const categoryId = str(args['categoryId']);
      const tagId = str(args['tagId']);
      const inScope = (id: string): boolean => {
        const feed = state.feeds.find((item) => item.id === id);
        if (feedId) return id === feedId;
        if (categoryId) return feed?.categoryId === categoryId;
        if (tagId) return (feed?.tags ?? []).some((tag) => tag.id === tagId);
        return true;
      };
      const targets = state.articles.filter((row) => !row.isRead && inScope(row.feedId ?? ''));
      for (const row of targets) row.isRead = true;
      return targets.length;
    },
    opml_export: () => '/tmp/feedora-e2e/backups/feedora.opml',
    opml_import: () => ({ imported: 0, skipped: 0, groupsCreated: 0 }),
    backup_create: () => '/tmp/feedora-e2e/backups/feedora.db',

    'plugin:event|listen': () => nextHandler++,
    'plugin:event|unlisten': () => null,
    'plugin:opener|open_url': (args) => {
      opened.push(str(args['url']));
      return null;
    },
  };

  for (const cmd of [
    'preview_open',
    'preview_set_bounds',
    'preview_set_visible',
    'preview_close',
  ]) {
    handlers[cmd] = () => null;
  }

  window.__TAURI_INTERNALS__ = {
    metadata: {
      currentWindow: { label: 'main' },
      currentWebview: { label: 'main', windowLabel: 'main' },
    },
    transformCallback: () => nextHandler++,
    convertFileSrc: (path: string) => path,
    invoke: async (cmd: string, args: Params = {}) => {
      calls.push({ cmd, args });
      const handler = handlers[cmd];
      if (!handler) throw `Command ${cmd} not found`;
      const delay = window.__E2E__?.delays?.[cmd];
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      return handler(args);
    },
  };
  window.__E2E__ = { calls, opened };
}
