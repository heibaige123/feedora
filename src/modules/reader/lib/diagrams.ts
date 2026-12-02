import { useEffect, useState } from 'react';

export interface DiagramPalette {
  bg: string;
  fg: string;
  muted: string;
}

type Render = (source: string, palette: DiagramPalette) => string;

// ELK layout is linear in node count, so an oversized fence is not a diagram a
// reader can use: it keeps its code block instead of blocking the frame.
const MAX_SOURCE = 20_000;

// The renderer (with its ELK layout engine) is the second-largest lazy module
// after the highlighter, and an article without a diagram must never fetch it.
let runtime: Render | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function isDiagramReady(): boolean {
  return runtime !== null;
}

export function loadDiagrams(): Promise<void> {
  if (runtime) return Promise.resolve();
  loading ??= import('./diagramRuntime')
    .then((module) => {
      runtime = module.renderDiagram;
      for (const listener of listeners) listener();
      listeners.clear();
    })
    .catch(() => {
      // Retried on the next article; an unrendered fence is a valid fallback.
      loading = null;
    });
  return loading;
}

export function renderDiagram(source: string, palette: DiagramPalette): string | null {
  if (!runtime || source.length > MAX_SOURCE) return null;
  try {
    return runtime(source, palette);
  } catch {
    // Unsupported families (gantt, pie, mindmap, …) and broken fences throw; the
    // reader shows them as code, which is still readable.
    return null;
  }
}

export function useDiagramReady(active: boolean): boolean {
  const [ready, setReady] = useState(isDiagramReady);

  useEffect(() => {
    if (ready || !active) return () => {};
    const listener = (): void => setReady(true);
    listeners.add(listener);
    void loadDiagrams();
    return () => {
      listeners.delete(listener);
    };
  }, [ready, active]);

  return ready;
}
