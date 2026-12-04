import { commands } from './bindings';
import type {
  AddResult,
  ArticleDetail,
  ArticleListResult,
  ArticleSummaryView,
  CategorySummary,
  DiscoverResult,
  FeedSummary,
  PurgeOutcome,
  RefreshResult,
  StorageUsage,
  TagRef,
  TagSummary,
  TrayConfig,
} from './bindings';

import { selectionQuery } from '@/shared/lib/selection';
import type { Selection } from '@/shared/lib/selection';

export function listFeeds(): Promise<FeedSummary[]> {
  return commands.feedsList();
}

export function discoverFeed(url: string): Promise<DiscoverResult> {
  return commands.feedsDiscover(url);
}

export function addFeed(url: string): Promise<AddResult> {
  return commands.feedsAdd(url);
}

export function refreshFeed(feedId: string): Promise<RefreshResult> {
  return commands.feedsRefresh(feedId);
}

export function refreshAll(): Promise<RefreshResult[]> {
  return commands.feedsRefreshAll();
}

export async function removeFeed(feedId: string): Promise<void> {
  await commands.feedsRemove(feedId);
}

export function feedIcon(feedId: string): Promise<string | null> {
  return commands.feedsIcon(feedId);
}

export function storageUsage(): Promise<StorageUsage> {
  return commands.storageUsage();
}

export function setStorageLimit(limitBytes: number | null): Promise<StorageUsage> {
  return commands.storageSetLimit(limitBytes);
}

export function purgeStorage(): Promise<PurgeOutcome> {
  return commands.storagePurge();
}

export function listGroups(): Promise<CategorySummary[]> {
  return commands.groupsList();
}

export function createGroup(name: string): Promise<CategorySummary> {
  return commands.groupsCreate(name);
}

export async function renameGroup(groupId: string, name: string): Promise<void> {
  await commands.groupsRename(groupId, name);
}

export async function removeGroup(groupId: string): Promise<void> {
  await commands.groupsRemove(groupId);
}

export async function setFeedGroup(feedId: string, groupId: string | null): Promise<void> {
  await commands.feedsSetGroup(feedId, groupId);
}

export async function reorderGroups(groupIds: string[]): Promise<void> {
  await commands.groupsReorder(groupIds);
}

export async function reorderFeeds(feedIds: string[]): Promise<void> {
  await commands.feedsReorder(feedIds);
}

export async function renameTag(tagId: string, name: string): Promise<void> {
  await commands.tagsRename(tagId, name);
}

export function listTags(): Promise<TagSummary[]> {
  return commands.tagsList();
}

export function setFeedTags(feedId: string, tags: string[]): Promise<TagRef[]> {
  return commands.feedsSetTags(feedId, tags);
}

/** What the add dialog collected; the write itself is `setFeedPlacement`. */
export interface FeedPlacement {
  groupId: string | null;
  tags: string[];
}

export const PAGE_SIZE = 100;

export function listArticles(
  selection: Selection,
  offset = 0,
  limit = PAGE_SIZE,
  unreadOnly = false,
): Promise<ArticleListResult> {
  return commands.articlesList({ ...selectionQuery(selection, unreadOnly), limit, offset });
}

export function getArticle(articleId: string, includeSummary: boolean): Promise<ArticleDetail> {
  return commands.articleGet(articleId, includeSummary);
}

/**
 * Warms the bodies of the rows the reader is about to open. Fire and forget: the
 * window learns the result through the `feedora://article-body` event.
 */
export async function prefetchBodies(articleIds: string[]): Promise<void> {
  await commands.articlesPrefetchBodies(articleIds);
}

/** Recomputes a cached summary; the caller invalidates its own detail cache. */
export function regenerateSummary(articleId: string): Promise<ArticleSummaryView> {
  return commands.articleSummaryRegenerate(articleId);
}

export async function setArticleRead(articleId: string, read: boolean): Promise<void> {
  await commands.articleSetRead(articleId, read);
}

export async function setArticleStarred(articleId: string, starred: boolean): Promise<void> {
  await commands.articleSetStarred(articleId, starred);
}

/** Where the reader stopped, 0..1 of the body. Only the next open reads it back. */
export async function setArticlePosition(articleId: string, ratio: number): Promise<void> {
  await commands.articleSetPosition(articleId, ratio);
}

export function markAllRead(
  feedId: string | null,
  categoryId: string | null,
  tagIds: string[] = [],
): Promise<number> {
  return commands.articlesMarkAllRead(feedId, categoryId, tagIds);
}

export async function backupDelete(path: string): Promise<void> {
  await commands.backupDelete(path);
}

export function agentWritesAllowed(): Promise<boolean> {
  return commands.agentWritesAllowed();
}

export function setAgentWritesAllowed(allowed: boolean): Promise<boolean> {
  return commands.agentWritesSetAllowed(allowed);
}

export async function configureTray(config: TrayConfig): Promise<void> {
  await commands.trayConfigure(config);
}

export function takeTrayMarkAllRead(): Promise<boolean> {
  return commands.trayTakeMarkAllRead();
}
