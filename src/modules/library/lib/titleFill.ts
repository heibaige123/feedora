const THREE_LINES = 3;
const FALLBACK_RATIO = 1.25;

export type TitleFillObserver = (
  node: HTMLElement,
  onChange: (fillsThreeLines: boolean) => void,
) => () => void;

function fillsThreeLines(node: HTMLElement): boolean {
  const style = getComputedStyle(node);
  const lineHeight = Number.parseFloat(style.lineHeight);
  const fontSize = Number.parseFloat(style.fontSize);
  const unit = lineHeight > 0 ? lineHeight : fontSize * FALLBACK_RATIO;
  return Math.round(node.clientHeight / unit) >= THREE_LINES;
}

// One ResizeObserver for the whole list: a hundred rows would otherwise each own an
// observer and re-read computed style on every resize they report.
export function createTitleFillObserver(): TitleFillObserver {
  const callbacks = new Map<Element, (fills: boolean) => void>();
  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const target = entry.target;
      const callback = callbacks.get(target);
      if (callback && target instanceof HTMLElement) callback(fillsThreeLines(target));
    }
  });

  return (node, onChange) => {
    callbacks.set(node, onChange);
    observer.observe(node);
    onChange(fillsThreeLines(node));
    return () => {
      callbacks.delete(node);
      observer.unobserve(node);
    };
  };
}
