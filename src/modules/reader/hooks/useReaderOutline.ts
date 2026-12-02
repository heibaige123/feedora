import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

import {
  activeSectionIndex,
  collectSections,
  describeSection,
  progressRatio,
  sameSections,
  sectionTop,
} from '../lib/outline';
import type { ReaderSection } from '../lib/outline';

export interface ReaderOutlineState {
  sections: ReaderSection[];
  activeIndex: number;
  progress: number;
  scrollToSection: (index: number) => void;
  scrollBy: (delta: number) => void;
}

interface OutlineContext {
  doc: Document;
  win: Window;
  elements: HTMLElement[];
  tops: number[];
}

const ACTIVE_OFFSET = 64;

function scrollerOf(doc: Document): Element {
  return doc.scrollingElement ?? doc.documentElement;
}

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

export function useReaderOutline(
  frameRef: RefObject<HTMLIFrameElement | null>,
  ready: boolean,
): ReaderOutlineState {
  const [sections, setSections] = useState<ReaderSection[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [progress, setProgress] = useState(0);
  const contextRef = useRef<OutlineContext | null>(null);

  useEffect(() => {
    if (!ready) return () => {};
    const frame = frameRef.current;
    const doc = frame?.contentDocument;
    const win = frame?.contentWindow;
    if (!doc || !win) return () => {};

    let disposed = false;
    let frameId = 0;

    const measure = (): void => {
      if (disposed) return;
      const scroller = scrollerOf(doc);
      const scrollTop = scroller.scrollTop;
      const elements = collectSections(doc);
      const next = elements.map(describeSection);
      contextRef.current = {
        doc,
        win,
        elements,
        tops: elements.map((element) => sectionTop(element, scrollTop)),
      };
      setSections((current) => (sameSections(current, next) ? current : next));
    };

    const sync = (): void => {
      frameId = 0;
      if (disposed) return;
      const scroller = scrollerOf(doc);
      const scrollTop = scroller.scrollTop;
      const range = scroller.scrollHeight - scroller.clientHeight;
      const context = contextRef.current;
      const tops = context?.tops ?? [];
      const index = activeSectionIndex(tops, scrollTop, ACTIVE_OFFSET);

      setProgress(progressRatio(scrollTop, scroller.scrollHeight, scroller.clientHeight));
      setActiveIndex(index === -1 && range <= 0 && tops.length > 0 ? 0 : index);
    };

    const schedule = (): void => {
      if (frameId === 0) frameId = requestAnimationFrame(sync);
    };

    const handleResize = (): void => {
      measure();
      schedule();
    };

    measure();
    sync();

    win.addEventListener('scroll', schedule, { passive: true });
    win.addEventListener('resize', handleResize);

    const observer = new ResizeObserver(handleResize);
    observer.observe(doc.documentElement);
    observer.observe(doc.body);

    return () => {
      disposed = true;
      win.removeEventListener('scroll', schedule);
      win.removeEventListener('resize', handleResize);
      observer.disconnect();
      if (frameId) cancelAnimationFrame(frameId);
      contextRef.current = null;
    };
  }, [frameRef, ready]);

  const scrollToSection = useCallback((index: number) => {
    const context = contextRef.current;
    const element = context?.elements[index];
    if (!context || !element) return;
    const scrollTop = scrollerOf(context.doc).scrollTop;
    context.win.scrollTo({
      top: Math.max(0, sectionTop(element, scrollTop) - 12),
      behavior: scrollBehavior(),
    });
  }, []);

  const scrollBy = useCallback((delta: number) => {
    contextRef.current?.win.scrollBy({ top: delta, behavior: 'auto' });
  }, []);

  return { sections, activeIndex, progress, scrollToSection, scrollBy };
}
