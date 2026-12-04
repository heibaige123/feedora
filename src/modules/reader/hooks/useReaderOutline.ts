import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

import {
  activeSectionIndex,
  collectSections,
  describeSection,
  progressRatio,
  readingLine,
  sameSections,
  scrollBoxOf,
  scrollMarkOf,
  sectionTop,
} from '../lib/outline';
import type { ReaderSection } from '../lib/outline';

interface ReaderOutlineState {
  sections: ReaderSection[];
  activeIndex: number;
  progress: number;
  scrollToSection: (index: number) => void;
  scrollBy: (delta: number) => void;
  scrollToTop: () => void;
}

interface OutlineContext {
  doc: Document;
  elements: HTMLElement[];
  tops: number[];
}

interface Pinned {
  index: number;
  landed: boolean;
}

// A clicked row scrolls its heading this far below the top edge.
const JUMP_OFFSET = 12;

// The body shows no scroll mark at rest; it stays visible this long after the last
// movement. The mark is a plain element in the article document, because WebKit
// does not reliably repaint a styled `::-webkit-scrollbar-thumb` on a class change.
const SCROLL_IDLE_MS = 700;

// How often the scroll position is sampled. It cannot be event-driven (see the note
// on `tick`), and a frame budget is the wrong default: 60 Hz kept the renderer awake
// for the whole time an article was on screen and changed nothing visible. Eight
// samples a second still reads as live on a thin progress bar and skips work when the
// window is hidden.
const SAMPLE_INTERVAL_MS = 120;

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

export function useReaderOutline(
  frameRef: RefObject<HTMLIFrameElement | null>,
  ready: boolean,
  loadId: number,
): ReaderOutlineState {
  const [sections, setSections] = useState<ReaderSection[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [progress, setProgress] = useState(0);
  const [epoch, setEpoch] = useState(0);
  const contextRef = useRef<OutlineContext | null>(null);
  const pinnedRef = useRef<Pinned | null>(null);

  useEffect(() => {
    if (!ready) return () => {};
    const frame = frameRef.current;
    const doc = frame?.contentDocument;
    const win = frame?.contentWindow;
    // A remounted iframe starts on about:blank; reading it would report a
    // zero-length document (100% progress) until the blob load fires loadId.
    if (!doc || !win || doc.URL === 'about:blank') {
      setSections((current) => (current.length === 0 ? current : []));
      setActiveIndex(-1);
      setProgress(0);
      return () => {};
    }

    let disposed = false;
    pinnedRef.current = null;

    const measure = (): void => {
      if (disposed) return;
      const box = scrollBoxOf(doc);
      const elements = collectSections(doc);
      const next = elements.map(describeSection);
      contextRef.current = {
        doc,
        elements,
        tops: elements.map((element) => sectionTop(element, box.top)),
      };
      setSections((current) => (sameSections(current, next) ? current : next));
    };

    // A jumped-to row stays marked until the document moves again: held while the
    // smooth scroll is still on its way, dropped once the heading has landed and
    // the reader keeps scrolling (scrollbar drag included), because a section
    // shorter than the reading line would otherwise hand the mark to its successor.
    const pinnedIndex = (elements: HTMLElement[] | undefined): number | null => {
      const pin = pinnedRef.current;
      if (!pin) return null;
      const rect = elements?.[pin.index]?.getBoundingClientRect();
      if (!rect) return pin.index;
      if (Math.abs(rect.top - JUMP_OFFSET) <= 3) pin.landed = true;
      else if (pin.landed) pinnedRef.current = null;
      return pinnedRef.current ? pin.index : null;
    };

    let last = { top: -1, height: -1, viewport: -1 };
    let timerId = 0;
    let idleTimer = 0;
    let mark: HTMLElement | null = null;

    const showMark = (): void => {
      if (mark) mark.style.opacity = '1';
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        if (mark) mark.style.opacity = '0';
      }, SCROLL_IDLE_MS);
    };

    const paintMark = (box: ReturnType<typeof scrollBoxOf>): void => {
      if (!mark) mark = doc.querySelector<HTMLElement>('.scroll-mark');
      if (!mark) return;
      const geometry = scrollMarkOf(box);
      if (geometry.height === 0) {
        mark.style.opacity = '0';
        return;
      }
      mark.style.height = `${geometry.height}px`;
      mark.style.transform = `translateY(${geometry.offset}px)`;
    };

    const sync = (): void => {
      if (disposed) return;
      const live = frameRef.current?.contentDocument;
      if (live && live !== doc && live.URL !== 'about:blank') {
        // The blob was swapped without a load we could hear: rebind instead of
        // reporting the old document's position (a frozen 0%) forever.
        setEpoch((value) => value + 1);
        return;
      }
      const box = scrollBoxOf(doc);
      const resized = box.scrollHeight !== last.height || box.clientHeight !== last.viewport;
      if (!resized && box.top === last.top) return;
      paintMark(box);
      if (box.top !== last.top) showMark();
      last = { top: box.top, height: box.scrollHeight, viewport: box.clientHeight };
      if (resized) measure();
      const context = contextRef.current;
      const tops = context?.tops ?? [];
      const index = activeSectionIndex(tops, box.top, readingLine(box.clientHeight));

      setProgress(progressRatio(box.top, box.scrollHeight, box.clientHeight));
      setActiveIndex(pinnedIndex(context?.elements) ?? (tops.length > 0 ? Math.max(0, index) : -1));
    };

    // WebKit fires no scroll event for a sandboxed body document: measured in a
    // WKWebView, a sandboxed blob iframe scrolled to 1200 while the window, a
    // capture listener on the document and the documentElement all saw 0 events
    // (the same iframe without `sandbox` fires normally). So the position is
    // sampled instead of pushed by events. `sync` early-returns when nothing moved,
    // so an idle article costs four property reads per sample and no renders.
    const tick = (): void => {
      if (disposed || window.document.hidden) return;
      sync();
    };

    const release = (): void => {
      pinnedRef.current = null;
    };

    // Only input can end a pin early; the frame-aware release lives in pinnedIndex.
    win.addEventListener('wheel', release, { passive: true });
    win.addEventListener('touchstart', release, { passive: true });
    win.addEventListener('pointerdown', release, { passive: true });
    win.addEventListener('keydown', release);

    measure();
    sync();
    timerId = window.setInterval(tick, SAMPLE_INTERVAL_MS);

    return () => {
      disposed = true;
      win.removeEventListener('wheel', release);
      win.removeEventListener('touchstart', release);
      win.removeEventListener('pointerdown', release);
      win.removeEventListener('keydown', release);
      window.clearInterval(timerId);
      window.clearTimeout(idleTimer);
      contextRef.current = null;
    };
  }, [frameRef, ready, loadId, epoch]);

  const scrollToSection = useCallback((index: number) => {
    const context = contextRef.current;
    const element = context?.elements[index];
    if (!context || !element) return;
    // The jump lands the heading 12px below the top while the reading line sits
    // ~40% down, so a section shorter than the line would hand the highlight to
    // its successor right away. Keep the clicked row until the reader scrolls.
    pinnedRef.current = { index, landed: false };
    setActiveIndex(index);
    const box = scrollBoxOf(context.doc);
    box.element.scrollTo({
      top: Math.max(0, sectionTop(element, box.top) - JUMP_OFFSET),
      behavior: scrollBehavior(),
    });
  }, []);

  const scrollBy = useCallback((delta: number) => {
    const context = contextRef.current;
    if (!context) return;
    scrollBoxOf(context.doc).element.scrollBy({ top: delta, behavior: 'auto' });
  }, []);

  const scrollToTop = useCallback(() => {
    const context = contextRef.current;
    if (!context) return;
    // A pin would outlive the jump and keep its row marked at the top.
    pinnedRef.current = null;
    scrollBoxOf(context.doc).element.scrollTo({ top: 0, behavior: scrollBehavior() });
  }, []);

  return { sections, activeIndex, progress, scrollToSection, scrollBy, scrollToTop };
}
