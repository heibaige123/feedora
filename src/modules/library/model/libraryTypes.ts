import type {
  AppError,
  ArticleDetail,
  ArticleRow,
  CategorySummary,
  Counts,
  FeedSummary,
  TagSummary,
} from '@/shared/api/bindings';
import type { FeedPlacement } from '@/shared/api/api';
import type { Selection } from '@/shared/lib/selection';
import type { ReadTarget, StarTarget } from '@/modules/library/hooks/useReading';

export interface UseLibrary {
  feeds: FeedSummary[];
  groups: CategorySummary[];
  tags: TagSummary[];
  articles: ArticleRow[];
  counts: Counts | null;
  selection: Selection;
  detail: ArticleDetail | null;
  selectedId: string | null;
  loading: boolean;
  // True until the first list of the session lands: the boot skeleton's only switch,
  // because a scope switch is not a boot (the previous answer stays on screen).
  booting: boolean;
  // Whether the settled list of the current selection is empty: the reader's empty copy
  // reads this, not `loading`, or a switch to another empty scope would say "pick one".
  listEmpty: boolean;
  detailLoading: boolean;
  // Bumped when a scope switch replaces the rows: the list's view-transition key.
  listGeneration: number;
  unreadOnly: boolean;
  refreshing: boolean;
  refreshingFeeds: string[];
  refreshProgress: { done: number; total: number } | null;
  error: AppError | null;
  dismissError: () => void;
  feedErrors: Record<string, string>;
  lastSyncedAt: string | null;
  selectView: (selection: Selection) => void;
  setUnreadOnly: (unreadOnly: boolean) => void;
  markAllRead: () => Promise<void>;
  /** Every unread article, regardless of the current selection (the tray's action). */
  markEverythingRead: () => Promise<void>;
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => Promise<void>;
  openArticle: (id: string) => Promise<void>;
  closeArticle: () => void;
  regenerateSummary: (articleId: string) => Promise<void>;
  toggleRead: (target: ReadTarget) => Promise<void>;
  toggleStar: (target: StarTarget) => Promise<void>;
  refreshAll: () => Promise<void>;
  refreshFeed: (feedId: string) => Promise<void>;
  afterFeedAdded: (result: { feed: FeedSummary }, placement?: FeedPlacement) => Promise<void>;
  removeFeed: (feedId: string) => Promise<void>;
  createGroup: (name: string) => Promise<CategorySummary | null>;
  renameGroup: (groupId: string, name: string) => Promise<void>;
  removeGroup: (groupId: string) => Promise<void>;
  setFeedGroup: (feedId: string, groupId: string | null) => Promise<void>;
  setFeedTags: (feedId: string, tags: string[]) => Promise<void>;
  setFeedPlacement: (feedId: string, groupId: string | null, tags: string[]) => Promise<void>;
  renameTag: (tagId: string, name: string) => Promise<void>;
  reorderGroups: (groupIds: string[]) => Promise<void>;
  reorderFeeds: (feedIds: string[]) => Promise<void>;
  reload: () => Promise<void>;
  /** The database was replaced (a backup restore): drop cached details, refetch. */
  replaceLibrary: () => void;
}
