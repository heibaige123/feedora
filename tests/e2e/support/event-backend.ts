/* eslint-disable unicorn/consistent-function-scoping -- functions injected into the page must be self-contained */

type Params = Record<string, unknown>;

/**
 * Extends the fake backend with the event plugin, so a spec can deliver what Rust
 * would push at the window (a background body fetch finishing, a tray click).
 *
 * The real plugin registers a listener per event name and routes the payload to the
 * callback id `transformCallback` handed out — not to an id of its own. Reproducing
 * that here is what makes `emit` reach the same listener the app registered.
 */
export function installEventBackend(): void {
  const internals = window.__TAURI_INTERNALS__;
  const e2e = window.__E2E__;
  if (!internals || !e2e) return;

  const callbacks: Record<number, (event: unknown) => void> = {};
  const listeners = new Map<string, number>();

  const register = internals.transformCallback;
  internals.callbacks = callbacks;
  internals.transformCallback = (callback, once) => {
    const id = register?.(callback, once) ?? 0;
    if (callback) callbacks[id] = callback;
    return id;
  };

  const handlers = e2e.handlers;
  if (!handlers) return;
  handlers['plugin:event|listen'] = (args: Params) => {
    const handler = Number(args['handler']);
    listeners.set(String(args['event']), handler);
    return handler;
  };

  e2e.emit = (event, payload) => {
    const handler = listeners.get(event);
    if (handler === undefined) return;
    callbacks[handler]?.({ event, id: handler, payload });
  };
}
