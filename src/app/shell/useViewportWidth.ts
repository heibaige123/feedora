import { useEffect, useState } from 'react';

export function useViewportWidth(): number {
  const [width, setWidth] = useState(() => window.innerWidth);

  useEffect(() => {
    let frame = 0;
    // One read per frame: the width drives the whole layout, and a window drag can
    // deliver several resize events per frame.
    const sync = (): void => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        setWidth(window.innerWidth);
      });
    };

    sync();
    window.addEventListener('resize', sync);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', sync);
    };
  }, []);

  return width;
}
