/**
 * Where the reader stopped, for this session.
 *
 * `article_get` carries the stored ratio, but the detail is cached for twenty
 * articles and reopening one from that cache would hand back the ratio it had when
 * it was *first* loaded — zero, the first time. This map is the session's own
 * memory, written as the reader scrolls, and it wins over the stored value until the
 * app restarts.
 *
 * Not zustand: nothing subscribes. It is a module-level singleton because the value
 * has to outlive the reader pane, and `src/shared/stores/` is where such things live.
 */

/** Roughly the detail cache's neighbourhood: one entry per recently opened article. */
const LIMIT = 200;

const places = new Map<string, number>();

/** Records the place; call this before the write to SQLite, not after. */
export function rememberPosition(articleId: string, ratio: number): void {
  if (!Number.isFinite(ratio)) return;
  places.delete(articleId);
  places.set(articleId, Math.min(1, Math.max(0, ratio)));
  if (places.size > LIMIT) {
    const oldest = places.keys().next().value;
    if (oldest !== undefined) places.delete(oldest);
  }
}

/**
 * The place to reopen at: this session's if it has one, the stored ratio otherwise.
 * A stored ratio a previous run wrote is the fallback, never the other way round —
 * the session saw the reader move.
 */
export function positionFor(articleId: string, stored: number): number {
  return places.get(articleId) ?? stored;
}

/** Drops every remembered place: the library behind them is gone (a restore). */
export function forgetPositions(): void {
  places.clear();
}
