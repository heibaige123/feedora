/* eslint-disable unicorn/consistent-function-scoping -- functions injected into the page must be self-contained */

type Params = Record<string, unknown>;

/**
 * Extends the fake backend with the menu-bar commands. Kept out of `fake-backend.ts`,
 * which is already at the 300-line limit, and injected as its own init script so it is
 * self-contained in the page like the core one.
 */
export function installTrayBackend(): void {
  const handlers = window.__E2E__?.handlers;
  if (!handlers) return;

  const shape = (value: unknown): Params => {
    if (typeof value !== 'object' || value === null) return {};
    const out: Params = {};
    for (const [key, item] of Object.entries(value)) out[key] = item;
    return out;
  };
  const only = (value: Params, allowed: string[]): Params => {
    const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
    if (unknown.length > 0) throw `unknown args ${unknown.join(', ')}`;
    return value;
  };

  handlers['tray_configure'] = (args) => {
    const config = only(shape(args['config']), [
      'showIcon',
      'showUnread',
      'showZero',
      'click',
      'labels',
    ]);
    const labels = only(shape(config['labels']), [
      'unread',
      'empty',
      'open',
      'refresh',
      'markAllRead',
      'quit',
      'tooltip',
    ]);
    for (const label of Object.values(labels)) {
      if (typeof label !== 'string' || label.trim() === '') throw 'invalid tray label';
    }
    if (config['click'] !== 'menu' && config['click'] !== 'window') throw 'invalid tray click';
    return null;
  };
  handlers['tray_take_mark_all_read'] = () => false;
}
