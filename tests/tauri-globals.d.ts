interface Window {
  __TAURI_INTERNALS__?: {
    invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
    metadata?: unknown;
    transformCallback?: (...args: never[]) => unknown;
    convertFileSrc?: (...args: never[]) => unknown;
  };
  __E2E__?: {
    calls: { cmd: string; args: Record<string, unknown> }[];
    opened: string[];
    delays?: Record<string, number>;
    /** Paint timeline filled by specs that sample the reader per animation frame. */
    frames?: string[];
  };
}
