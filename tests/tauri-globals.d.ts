interface Window {
  __TAURI_INTERNALS__?: {
    invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
    metadata?: unknown;
    /** Event handler ids, as the Rust side registers them. */
    callbacks?: Record<number, (event: unknown) => void>;
    transformCallback?: (callback?: (event: unknown) => void, once?: boolean) => number;
    convertFileSrc?: (...args: never[]) => unknown;
  };
  __E2E__?: {
    calls: { cmd: string; args: Record<string, unknown> }[];
    opened: string[];
    delays?: Record<string, number>;
    /** Paint timeline filled by specs that sample the reader per animation frame. */
    frames?: string[];
    /**
     * Delivers a Rust event to the listeners the app registered. The app's event API
     * goes through `plugin:event|listen`, which the fake backend records.
     */
    emit?: (event: string, payload: unknown) => void;
    /** The fake backend's command table; extra suites register their own commands. */
    handlers?: Record<string, (args: Record<string, unknown>) => unknown>;
    /** Live fixture state, shared with the extra init scripts that extend the backend. */
    state?: {
      articles: { id: string }[];
      details: Record<string, Record<string, unknown>>;
      /** Reading positions the reader wrote, keyed by article id. */
      positions?: Record<string, number>;
    };
  };
}
