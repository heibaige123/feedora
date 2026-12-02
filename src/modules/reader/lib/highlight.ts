import { useEffect, useState } from 'react';

type HighlightFn = (code: string, language: string | null) => string | null;

// highlight.js core plus nineteen grammars is the single largest module in the
// app, and most sessions never render a code block: it is fetched on idle and the
// article body is rebuilt once if a code article was opened before it landed.
let runtime: HighlightFn | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function isHighlightReady(): boolean {
  return runtime !== null;
}

export function loadHighlight(): Promise<void> {
  if (runtime) return Promise.resolve();
  loading ??= import('./highlightRuntime')
    .then((module) => {
      runtime = module.highlightCode;
      for (const listener of listeners) listener();
      listeners.clear();
    })
    .catch(() => {
      // Retried on the next article; an unhighlighted body is a valid fallback.
      loading = null;
    });
  return loading;
}

export function highlightCode(code: string, language: string | null): string | null {
  return runtime ? runtime(code, language) : null;
}

export function useHighlightReady(): boolean {
  const [ready, setReady] = useState(isHighlightReady);

  useEffect(() => {
    if (ready) return () => {};
    const listener = (): void => setReady(true);
    listeners.add(listener);
    void loadHighlight();
    return () => {
      listeners.delete(listener);
    };
  }, [ready]);

  return ready;
}
